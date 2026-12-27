import {GoogleGenAI,HarmCategory,HarmBlockThreshold,Modality,Type} from '@google/genai';
import {db} from '../db.js';
import {approvedNews,approvedFeeds} from './news.js';
import type {WorldProvider} from './engine.js';
import {WorldRequestError,classifyProviderError,classifyFinishReason} from './diagnostics.js';
const safety=[HarmCategory.HARM_CATEGORY_HATE_SPEECH,HarmCategory.HARM_CATEGORY_HARASSMENT,HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT].map(category=>({category,threshold:HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE}));
export function worldProvider(makeClient:(key:string)=>GoogleGenAI=apiKey=>new GoogleGenAI({apiKey,httpOptions:{apiVersion:'v1beta',retryOptions:{attempts:1}}})):WorldProvider|null{
 const apiKey=process.env.MB_JARVIS_WORLD_API_KEY||(process.env.MB_JARVIS_WORLD_SHARE_EXISTING_KEY==='true'?(db.geminiApiKey||process.env.GEMINI_API_KEY):null);
 const model=process.env.MB_JARVIS_WORLD_TEXT_MODEL||db.providerConfig.ai.geminiModel||process.env.GEMINI_MODEL;
 if(!apiKey||!model)return null;
 const ai=makeClient(apiKey);
 return {
  newsReady:approvedFeeds().length>0,
  mediaKinds: (['image','music'] as const).filter(k=>k==='image'?process.env.MB_JARVIS_WORLD_IMAGE_MODEL:process.env.MB_JARVIS_WORLD_MUSIC_MODEL),
  async generate(input,instructions,opts){
   const signal=AbortSignal.any([opts.signal,AbortSignal.timeout(25000)]);
   if(signal.aborted)throw new WorldRequestError('lease_cancelled');
   if(opts.news)return approvedNews(signal,opts.newsSlot);
   let r;try{r=await ai.models.generateContent({model,contents:opts.attachment?[{role:'user',parts:[{text:input},{inlineData:{mimeType:opts.attachment.mime,data:opts.attachment.bytes.toString('base64')}}]}]:input,config:{systemInstruction:instructions,maxOutputTokens:opts.maxTokens,abortSignal:signal,httpOptions:{timeout:25000,retryOptions:{attempts:1}},safetySettings:safety,...(opts.json?{responseMimeType:'application/json',responseSchema:{type:Type.OBJECT,properties:{action:{type:Type.STRING,enum:['post','reply','pass']},body:{type:Type.STRING},replyTo:{type:Type.STRING,nullable:true},media:{type:Type.STRING,nullable:true,enum:['image','music']},mediaPrompt:{type:Type.STRING,nullable:true}},required:['action']}}:{})}});
   }catch(error){throw new WorldRequestError(opts.signal.aborted?'lease_cancelled':signal.aborted?'provider_timeout':classifyProviderError(error,opts.signal));}
   const finish=r.candidates?.[0]?.finishReason;
   if(finish&&finish!=='STOP')throw new WorldRequestError(classifyFinishReason(finish));
   if(r.promptFeedback?.blockReason&&r.promptFeedback.blockReason!=='BLOCKED_REASON_UNSPECIFIED')throw new WorldRequestError(r.promptFeedback.blockReason==='OTHER'?'provider_finish_reason':'provider_safety');
   if(!r.text?.trim())throw new WorldRequestError('provider_no_text');
   return {text:r.text.trim()};
  },
  async media(kind,description,parent){
   // Only when separately authorized by owner. Same key, no uploads, no external URL retrieval.
   const model=kind==='image'?process.env.MB_JARVIS_WORLD_IMAGE_MODEL:process.env.MB_JARVIS_WORLD_MUSIC_MODEL;
   if(!model||parent.aborted)return null;
   const prompt=kind==='image'
    ?'Create an ORIGINAL fictional, family-friendly illustration or photo-like scene. No real people, copyrighted characters, logos, brands, explicit or harmful content. No embedded text. Description: '
    :'Create a wholly original 30-second instrumental clip. No vocals, lyrics, existing songs, distinctive hooks, samples, melodies or imitations of existing recordings/artists. Description: ';
   const signal=AbortSignal.any([parent,AbortSignal.timeout(180000)]);
   const r=await ai.models.generateContent({model,contents:prompt+description,config:{abortSignal:signal,httpOptions:{timeout:180000,retryOptions:{attempts:1}},...(kind==='image'?{responseModalities:[Modality.IMAGE],safetySettings:safety}:{})}});
   const allowed=kind==='image'?['image/jpeg','image/png','image/webp']:['audio/mpeg'];
   if(r.candidates?.[0]?.finishReason&&r.candidates[0].finishReason!=='STOP')return null;
   const p=r.candidates?.[0]?.content?.parts?.find(p=>p.inlineData?.mimeType&&allowed.includes(p.inlineData.mimeType)&&p.inlineData.data)?.inlineData;
   if(!p?.data||!p.mimeType||p.data.length>2097152)return null;
   return {mime:p.mimeType,bytes:Buffer.from(p.data,'base64')};
  }
 };
}
