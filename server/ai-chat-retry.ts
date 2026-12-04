// A single retry for an explicit transient provider 5xx response. The caller
// supplies the remaining deadline to its cancellable HTTP request. Never retry
// authentication, safety, quota, rate-limit, malformed replies or timeouts.
export async function retryTransientChat<T>(send:(remainingMs:number)=>Promise<T>,options:{budgetMs?:number;delayMs?:number}={}):Promise<T> {
  const deadline=Date.now()+(options.budgetMs??30000);
  try{return await send(Math.max(1,deadline-Date.now()));}
  catch(error){
    const failure=(error as {failure?:{kind?:string;status?:number}})?.failure;
    const delay=options.delayMs??350;
    if(failure?.kind!=='unavailable'||!failure.status||failure.status<500||failure.status>599||deadline-Date.now()<delay+1000)throw error;
    await new Promise(resolve=>setTimeout(resolve,delay));
    return send(Math.max(1,deadline-Date.now()));
  }
}
