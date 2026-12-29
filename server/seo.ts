import { parseWorkRange } from './shared/craftsman-input.js';
import { containsSiteName, daysOfWeek, jobGuide, profileSeo, publicPhone, tradeExamples } from '../src/profileSeo.js';
import { catalogSeo, homeSeo } from '../src/catalogSeo.js';
import { servicePolicies, type PolicyTopic } from '../src/servicePolicies.js';
import { Router } from 'express';
import { financialTerms, FINANCIAL_TERMS_VERSION } from '../src/financialTerms.js';
import { readFileSync } from 'node:fs';
import { db } from './db.js';
import { professionSeo } from './professionSeo.js';
import { getProfessionSeo } from './professionSeoLocales.js';
import type { Language } from '../src/types.js';
import { localizedCraftPath, craftSeoLanguages, craftSeoCopy, craftSeoCities, localService, sewerServiceLabel, sewerCleaningIntro, sewerDirectoryIntro } from '../src/craftSeo.js';
import { getPlatformInformation } from './platformInformation.js';
import { informationFor, formatPublicPrice, platformTopicSummary, platformTermsGroup, restaurantInformationFor } from '../src/platformInformation.js';
import { restaurantTop15Terms, RESTAURANT_TOP15_TERMS_VERSION } from './restaurants/terms.js';

export const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');
import { quoteGuide } from './tradeQuoteGuide.js';
import {profilePath, serviceInCity, serviceQuestion, type DirectoryContact} from '../src/craftSeo.js';
const categoryPath = (city: string, profession: string) => `/xelosnebi/${encodeURIComponent(city)}/${encodeURIComponent(profession)}`;
const professionPath = (id: string) => `/profesiebi/${encodeURIComponent(id)}`;
const publicImage = (value: string | undefined, origin: string) => {
  try {
    const url = new URL(value || '/icons/icon-512.jpg', origin);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : `${origin}/icons/icon-512.jpg`;
  } catch { return `${origin}/icons/icon-512.jpg`; }
};

function pageMetadata(template: string, title: string, description: string, canonical: string, image: string, graph: unknown[], lang: Language = 'ka') {
  return template.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`).replace(/<title>[\s\S]*?<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, () => `<meta name="description" content="${escapeHtml(description)}" />`)
    .replace(/<link rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${escapeHtml(canonical)}" />`)
    .replace(/<meta property="og:title"[^>]*>/, () => `<meta property="og:title" content="${escapeHtml(title)}" />`)
    .replace(/<meta property="og:description"[^>]*>/, () => `<meta property="og:description" content="${escapeHtml(description)}" />`)
    .replace(/<meta property="og:image"[^>]*>/, () => `<meta property="og:image" content="${escapeHtml(image)}" />`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<script type="application/ld+json">${json({ '@context': 'https://schema.org', '@graph': graph })}</script>`)
    .replace('</head>', () => `<meta property="og:url" content="${escapeHtml(canonical)}" /><meta property="og:locale" content="${lang === 'ka' ? 'ka_GE' : lang === 'ru' ? 'ru_RU' : 'en_US'}" /><meta name="robots" content="index, follow, max-image-preview:large" /></head>`);
}
export function publicProfiles(lang: Language = 'ka') {
  return [...db.craftsmen.values()].filter(c => ['ACTIVE','EXPIRED'].includes(c.status) && db.users.get(c.userId)?.status === 'ACTIVE')
    .flatMap(c => [c.professionId,...[...db.additionalProfessionListings.values()].filter(a=>a.craftsmanId===c.id).map(a=>a.professionId)]
      .filter(id=>db.hasActiveProfession(c,id)).map(id=>db.toPublicCraftsman(c,lang,id)));
}

export function seoRouter(templatePath: string) {
  const router = Router();
  const template = readFileSync(templatePath, 'utf8');
  const origin = 'https://masterboy.ge';
  // The API, bank callbacks and health checks run before this production router.
  // Keep installation assets available to clients still running on the old origin.
  const localResources = /^\/(?:(?:api|assets|cabinet-preview|icons|images|fonts|payment-logos)(?:\/|$)|(?:health|ping|sw\.js|manifest\.json|app-bootstrap\.js|desktop-mode\.js|desktop-business\.css)$)/i;
  router.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') ||
        !/^(?:master-boy\.onrender\.com|www\.masterboy\.ge)\.?(?::\d+)?$/i.test(req.headers.host ?? '') ||
        localResources.test(req.path)) return next();

    // Use a fixed authority and preserve the original encoded path and query.
    const raw = req.originalUrl;
    if (!raw.startsWith('/')) return res.sendStatus(400);
    const queryAt = raw.indexOf('?');
    const query = queryAt < 0 ? '' : raw.slice(queryAt);
    const path = /^\/index\.html\/?$/i.test(req.path) ? '/'
      : /^\/favicon\.ico\/?$/i.test(req.path) ? '/icons/icon-192.jpg' : req.path;
    if (query) res.set('Cache-Control', 'private, no-store');
    return res.status(301).location(origin + path + query).end();
  });
  const catalogEnabled = (screen: keyof typeof catalogSeo) => screen === 'restaurants'
    ? process.env.RESTAURANTS_ENABLED === 'true' : process.env.EVENTS_DIRECTORY_ENABLED === 'true';
  const activeCatalogs = () => (Object.keys(catalogSeo) as (keyof typeof catalogSeo)[]).filter(catalogEnabled);
  const profiles = () => publicProfiles();
  const categories = () => [...new Set(profiles().map(c => categoryPath(c.cityId, c.professionId)))];
  router.get('/index.html', (_req, res) => res.redirect(301, '/'));
  router.get('/favicon.ico', (_req, res) => res.redirect(301, '/icons/icon-192.jpg'));
  router.get('/robots.txt', (_req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`));
  router.get('/sitemap.xml', (_req, res) => {
    const directoryPaths = [...new Set([...db.professions.filter(p => professionSeo[p.id]).map(p => professionPath(p.id)), ...categories(), ...profiles().map(c => profilePath(c)),...activeCatalogs().map(screen => catalogSeo[screen].path)])];
    const languageLinks = (path: string) => [...craftSeoLanguages.map(lang => `<xhtml:link rel="alternate" hreflang="${lang}" href="${escapeHtml(origin + localizedCraftPath(path, lang))}" />`), `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeHtml(origin + path)}" />`].join('');
    const staticUrls = ['/', '/financial-terms', '/platform-info', '/tools'].map(path => `<url><loc>${escapeHtml(origin + path)}</loc></url>`).join('');
    const directoryUrls = directoryPaths.flatMap(path => craftSeoLanguages.map(lang => `<url><loc>${escapeHtml(origin + localizedCraftPath(path, lang))}</loc>${languageLinks(path)}</url>`)).join('');
    res.set('Cache-Control', 'no-cache').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${staticUrls}${directoryUrls}</urlset>`);
  });
  for (const screen of Object.keys(catalogSeo) as (keyof typeof catalogSeo)[]) {
    const catalog = catalogSeo[screen];
    const paths = craftSeoLanguages.map(lang => localizedCraftPath(catalog.path, lang));
    router.get(paths, (req, res) => {
      if (!catalogEnabled(screen)) return res.set('X-Robots-Tag', 'noindex').sendStatus(404);
      const language = craftSeoLanguages.find(lang => localizedCraftPath(catalog.path, lang) === req.path);
      if (!language) {
        const path = req.path.toLowerCase().replace(/\/$/, '');
        return res.redirect(301, paths.find(p => p === path) ?? catalog.path);
      }
      const copy = catalog[language];
      const title = copy.title + ' | Master Boy';
      const canonical = origin + localizedCraftPath(catalog.path, language);
      const links = craftSeoLanguages.map(lang => `<link rel="alternate" hreflang="${lang}" href="${origin + localizedCraftPath(catalog.path, lang)}" />`).join('');
      const nav = craftSeoLanguages.map(lang => `<a hreflang="${lang}" href="${localizedCraftPath(catalog.path, lang)}">${escapeHtml(catalog[lang].title)}</a>`).join(' · ');
      const content = `<main><a href="/">Master Boy</a><h1>${escapeHtml(copy.title)}</h1><p>${escapeHtml(copy.desc)}</p><nav>${nav}</nav></main>`;
      const graph = [{ '@type': 'CollectionPage', name: copy.title, url: canonical, description: copy.desc, inLanguage: language }];
      const html = pageMetadata(template, title, copy.desc, canonical, origin + catalog.image, graph, language)
        .replace('</head>', () => links + `<link rel="alternate" hreflang="x-default" href="${origin + catalog.path}" /></head>`)
        .replace(/<div id="root">[\s\S]*?<script src="\/app-bootstrap.js"><\/script>/, () => `<div id="root">${content}</div><script type="application/json" id="mb-public-page">${json({screen, title, language})}</script><script src="/app-bootstrap.js"></script>`);
      return res.set('Cache-Control', 'no-cache').type('html').send(html);
    });
  }
  router.get('/tools', (_req, res) => {
    const title = 'ამინდი, დოლარის კურსი და კალკულატორი | Master Boy';
    const description = 'საქართველოს ქალაქების 7-დღიანი ამინდის პროგნოზი, საქართველოს ბანკის დოლარის კურსი და უფასო კალკულატორი.';
    const canonical = origin + '/tools';
    const content = '<main><a href="/">Master Boy</a><h1>ამინდი, დოლარის კურსი და კალკულატორი</h1><p>აირჩიეთ ქალაქი 7-დღიანი ამინდის პროგნოზისთვის. წყარო: MET Norway / ECMWF.</p><p>დოლარის ყიდვისა და გაყიდვის კურსი: საქართველოს ბანკი. ვალუტის კონვერტაცია და ჩვეულებრივი კალკულატორი.</p></main>';
    const html = pageMetadata(template, title, description, canonical, publicImage(undefined, origin), [{ '@type': 'WebPage', name: title, description, url: canonical, inLanguage: 'ka' }])
      .replace(/<div id="root">[\s\S]*?<script src="\/app-bootstrap.js"><\/script>/, () => '<div id="root">' + content + '</div><script type="application/json" id="mb-public-page">' + json({screen: 'tools', title}) + '</script><script src="/app-bootstrap.js"></script>');
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  });
  router.get('/platform-info', (_req, res) => {
    const copy = informationFor('ka');
    const info = getPlatformInformation();
    const terms = financialTerms.ka;
    const paragraphs = (texts: readonly string[]) => texts.map(text => `<p>${escapeHtml(text)}</p>`).join('');
    const section = (index: number, body: string) => `<section id="information-${index}"><h2>${index + 1}. ${escapeHtml(copy.headings[index])}</h2>${body}</section>`;
    const contacts = Object.values(info.merchant).map((value, i) => `<p>${escapeHtml(copy.contactLabels[i])}: ${escapeHtml(value || '—')}</p>`).join('');
    const priceTable = info.top15.length ? `<details><summary>${escapeHtml(copy.allPrices)}</summary><table><thead><tr><th>${escapeHtml(copy.category)}</th><th>${escapeHtml(copy.price)}</th></tr></thead><tbody>${info.top15.map(row => `<tr><td>${escapeHtml(row.city)} / ${escapeHtml(row.profession)}</td><td>${escapeHtml(formatPublicPrice(row))}</td></tr>`).join('')}</tbody></table></details>` : '';
    const prices = [...new Set(info.top15.map(formatPublicPrice))];
    const financial = `<h3>${escapeHtml(copy.financial)}</h3><small>${FINANCIAL_TERMS_VERSION}</small>${paragraphs([terms.introduction])}${terms.sections.map(([heading, body]) => `<h4>${escapeHtml(heading)}</h4>${paragraphs([body])}`).join('')}<a href="/financial-terms">${escapeHtml(terms.title)}</a>`;
    const restaurant = restaurantInformationFor('ka');
    const restaurantBody = restaurant.sections.map(([heading, body], index) =>
      `<section><h2>${escapeHtml(heading)}</h2>${paragraphs(body)}${index === restaurant.sections.length - 1 ? paragraphs(copy.privacy.slice(6)) : ''}${index === 2 ? `<h3>${escapeHtml(restaurant.checkout)}</h3><small>${RESTAURANT_TOP15_TERMS_VERSION}</small>${paragraphs([restaurantTop15Terms.ka])}` : ''}</section>${index === 0 ? `<section><h2>${escapeHtml(copy.headings[1])}</h2>${contacts}</section>` : ''}`).join('');
    const sharedUsage = `<section><h2>${escapeHtml(copy.headings[6])}</h2>${paragraphs([copy.usage[0], copy.usage[2]])}</section>`;
    const craftsmenBody = `${section(0, paragraphs(copy.about))}${section(1, contacts)}${section(2, paragraphs(copy.services))}${section(3, paragraphs([`${copy.listing}: ${formatPublicPrice(info.listing)}`, `${copy.top15}: ${prices.join(' / ') || copy.unavailable}`, copy.pricing]) + priceTable)}${section(4, paragraphs(copy.delivery) + financial)}${section(5, paragraphs(copy.privacy))}${section(6, paragraphs(copy.usage))}`;
    const policy = servicePolicies.ka;
    const topic = (id: PolicyTopic, body: string) => `<details id="${id}" name="${platformTermsGroup}"><summary class="${platformTopicSummary}">${escapeHtml(policy[id])}</summary>${body}</details>`;
    const contactBlock = `<section><h2>${escapeHtml(copy.headings[1])}</h2>${contacts}</section>`;
    const eventBody = (id: 'holiday-apartments' | 'holiday-homes') => paragraphs([
      id === 'holiday-apartments' ? policy.hall : policy.organizer, policy.eventOffer, policy.paymentHelp, policy.statutory, copy.usage[0],
    ]) + contactBlock;
    const content = `<main style="max-width:720px;margin:auto;padding:16px;overflow-wrap:anywhere"><a href="/">Master Boy</a><h1>${escapeHtml(copy.title)}</h1>${
      topic('privacy', paragraphs([policy.sharedPrivacy, ...copy.privacy]) + contactBlock)
    }${topic('payments', paragraphs([policy.paymentSummary, policy.paymentHelp, policy.statutory, copy.usage[0]]) + contactBlock)}${
      topic('restaurants', restaurantBody + sharedUsage)
    }${topic('holiday-apartments', eventBody('holiday-apartments'))}${topic('holiday-homes', eventBody('holiday-homes'))}${topic('craftsmen', craftsmenBody)}</main>`;
    const title = `${copy.title} | Master Boy`;
    const description = copy.about[0];
    const canonical = `${origin}/platform-info`;
    const html = pageMetadata(template, title, description, canonical, publicImage(undefined, origin), [{ '@type': 'WebPage', name: title, url: canonical, inLanguage: 'ka' }])
      .replace(/<div id="root">[\s\S]*?<script src="\/app-bootstrap.js"><\/script>/, () => `<div id="root">${content}</div><script type="application/json" id="mb-public-page">${json({ screen: 'platform-info', title })}</script><script src="/app-bootstrap.js"></script>`);
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  });
  router.get('/financial-terms', (_req, res) => {
    const terms = financialTerms.ka;
    const disclosure = db.merchantDisclosure;
    const title = `${terms.title} | მასტერ ბოი`;
    const description = terms.introduction;
    const canonical = `${origin}/financial-terms`;
    const merchant = `<section><h2>Master Boy — საკონტაქტო და საიდენტიფიკაციო ინფორმაცია</h2><p>იურიდიული დასახელება: ${escapeHtml(disclosure.legalName || 'არ არის მითითებული')}</p><p>საიდენტიფიკაციო კოდი: ${escapeHtml(disclosure.identificationCode || 'არ არის მითითებული')}</p><p>მისამართი: ${escapeHtml(disclosure.address || 'არ არის მითითებული')}</p><p>ტელეფონი: ${escapeHtml(disclosure.phone || 'არ არის მითითებული')}</p><p>ელფოსტა: ${escapeHtml(disclosure.email || 'არ არის მითითებული')}</p></section>`;
    const content = `<main style="max-width:720px;margin:auto;padding:24px"><a href="/">მასტერ ბოი</a><h1>${escapeHtml(terms.title)}</h1>${merchant}<p>${escapeHtml(terms.introduction)}</p>${terms.sections.map(([heading, body]) => `<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(body)}</p></section>`).join('')}<small>${FINANCIAL_TERMS_VERSION}</small></main>`;
    const bootstrap = { screen: 'financial-terms', title };
    const html = pageMetadata(template, title, description, canonical, publicImage(undefined, origin), [
      { '@type': 'WebPage', name: title, description, url: canonical, inLanguage: 'ka' },
    ])
      .replace(/<div id="root">[\s\S]*?<script src="\/app-bootstrap.js"><\/script>/, `<div id="root">${content}</div><script type="application/json" id="mb-public-page">${json(bootstrap)}</script><script src="/app-bootstrap.js"></script>`);
    res.set('Cache-Control', 'no-cache').type('html').send(html);
  });
  router.get(['/', '/xelosani/:id', '/xelosnebi/:city/:profession', '/profesiebi/:profession', '/:language(en|ru)/profesiebi/:profession', '/:language(en|ru)/xelosnebi/:city/:profession', '/:language(en|ru)/xelosani/:id'], (req, res, next) => {
    try {
      const lang: Language = req.params.language === 'ru' ? 'ru' : req.params.language === 'en' ? 'en' : 'ka';
      const copy = craftSeoCopy[lang];
      const pathFor = (path: string) => localizedCraftPath(path, lang);
      const all = publicProfiles(lang);
      const profile = req.params.id ? all.find(c => c.id === req.params.id && (req.query.professionId===undefined || c.professionId===req.query.professionId)) : undefined;
      const detail = profile && profileSeo(profile, lang);
      const isCategory = !!req.params.city;
      const categoryCity = isCategory && db.cities.find(c=>c.isActive && c.id===req.params.city);
      const categoryProfession = isCategory && db.professions.find(p=>p.id===req.params.profession);
      const isProfession = /^\/(?:en\/|ru\/)?profesiebi\//.test(req.path);
      const profession = isProfession ? db.professions.find(p => p.id === req.params.profession && professionSeo[p.id]) : undefined;
      const selected = isCategory ? all.filter(c => c.cityId === req.params.city && c.professionId === req.params.profession) : isProfession ? all.filter(c => c.professionId === req.params.profession) : all;
      if ((req.params.id && !profile) || (isCategory && (!categoryCity || !categoryProfession)) || (isProfession && !profession)) {
        return res.status(404).set('X-Robots-Tag', 'noindex').type('html').send(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${copy.missing} | Master Boy</title><h1>${copy.missing}</h1><a href="/">Master Boy</a></html>`);
      }
      const emptyCategory = isCategory && selected.length===0;
      const cityLabel = categoryCity ? categoryCity.name[lang] : '';
      const professionLabel = categoryProfession ? categoryProfession.name[lang] : '';
      const professionInfo = profession && getProfessionSeo(profession.id, lang);
      const top15Label = (profile ? profile.isTop15 : selected.some(c => c.isTop15)) ? ' — TOP 15' : '';
      const sewerDirectory = !profile && (isCategory || isProfession) && req.params.profession === 'prof-sewer-cleaning';
      const sewerCity = isCategory ? cityLabel : undefined;
      const sewerHeading = sewerServiceLabel(lang, sewerCity);
      const sewerIntro = sewerDirectory ? (isCategory ? sewerCleaningIntro : sewerDirectoryIntro)[lang] : undefined;
      const sewerDescription = sewerHeading + '. ' + {
        ka: 'კანალიზაცია გაიჭედა? გჭირდებათ სანტექნიკოსი? შეარჩიეთ სპეციალისტი და ჰკითხეთ, რა ღირს მილის გაწმენდა და გამოძახება.',
        ru: 'Засорилась канализация? Нужен сантехник? Выберите мастера и уточните цену прочистки и выезда.',
        en: 'Blocked drains or sewers? Find a plumber and ask about drain cleaning methods and call-out fees.',
      }[lang];
      const tbilisiPainting = isCategory && req.params.city === 'city-tbilisi' && req.params.profession === 'prof-painting';
      const paintingCopy = {
        ka: {
          heading: 'მალიარი თბილისში',
          description: 'იპოვეთ მალიარი თბილისში კედლებისა და ჭერის შესაღებად. თუ სამღებრო სამუშაოები (მალიარკა) გჭირდებათ, დაურეკეთ ხელოსანს მითითებულ საჯარო ნომერზე.',
        },
        ru: {
          heading: 'Маляр в Тбилиси',
          description: 'Найдите маляра в Тбилиси для покраски стен и потолков. Если нужны малярные работы (малярка), позвоните мастеру по указанному номеру.',
        },
        en: {
          heading: 'Painter in Tbilisi',
          description: 'Find a painter in Tbilisi for interior painting, including walls and ceilings. Call a tradesperson directly using their public number.',
        },
      }[lang];
      const targetedCopy = emptyCategory ? undefined : tbilisiPainting ? paintingCopy : sewerDirectory ? { heading: sewerHeading, description: sewerDescription } : undefined;
      const home = homeSeo(catalogEnabled('restaurants'), catalogEnabled('events'));
      const directoryName = profession && (profession.id === 'prof-painter' && lang !== 'ka'
        ? (lang === 'ru' ? 'Малярные работы' : 'Painting services') : profession.name[lang]);
      const directoryHeading = sewerDirectory ? sewerHeading : directoryName;
      const cityHeadingText = isCategory ? serviceInCity(req.params.profession, professionLabel, cityLabel, lang) : '';
      const question = isCategory && !emptyCategory ? serviceQuestion(req.params.profession, lang) : undefined;
      const homeLabel = {ka: 'მთავარი', ru: 'Главная', en: 'Home'}[lang];
      const title = targetedCopy?.heading ?? (profile && detail ? detail.label + top15Label
        : isCategory ? cityHeadingText + top15Label : directoryName ? directoryName + top15Label : home.title);
      const description = emptyCategory ? copy.empty : targetedCopy ? targetedCopy.description : detail ? detail.description
        : isCategory ? cityHeadingText + '. ' + (question ?? {
          ka: 'გაეცანით ხელოსნების პროფილებს და წინასწარ შეათანხმეთ სამუშაოს ფასი და ვადა.',
          ru: 'Сравните профили мастеров и заранее уточните стоимость и сроки работы.',
          en: 'Compare local tradespeople and ask about prices and availability before booking.',
        }[lang])
        : professionInfo && directoryName ? (professionInfo.service.startsWith(directoryName + ' ')
          ? professionInfo.service : directoryName + '. ' + professionInfo.service)
        : home.desc;
      const basePath = profile ? profilePath(profile) : isCategory ? categoryPath(req.params.city, req.params.profession) : profession ? professionPath(profession.id) : '/';
      const canonical = origin + pathFor(basePath);
      const ordered = [...selected].sort((a, b) => Number(!!b.isTop15) - Number(!!a.isTop15));
      // Only send already-public fields for this exact profession to the directory.
      const contacts: DirectoryContact[] = (profession || isCategory ? ordered : []).map(c => ({
        href: pathFor(profilePath(c)), name: c.name, city: c.cityName, top: !!c.isTop15, phone: publicPhone(c),
      }));
      const links = contacts.map(c => {
        const name = containsSiteName(c.name) ? '<span data-nosnippet>' + escapeHtml(c.name) + '</span>' : escapeHtml(c.name);
        const call = c.phone ? ` · <a href="tel:${c.phone}">${c.phone}</a>` : '';
        return `<li><a href="${escapeHtml(c.href)}">${name} — ${escapeHtml(c.city)}</a>${c.top ? ' <span>TOP 15</span>' : ''}${call}</li>`;
      }).join('');
      const directoryTasks = profession ? tradeExamples(profession.id, lang) : [];
      const taskGuide = (tasks: readonly string[]) => tasks.length ? `<details data-job-guide><summary>${escapeHtml(jobGuide[lang].heading)}</summary><p>${escapeHtml(jobGuide[lang].note)}</p><ul>${tasks.map(task => `<li>${escapeHtml(task)}</li>`).join('')}</ul></details>` : '';
      const professionContent = professionInfo ? `<p>${escapeHtml(professionInfo.service)}</p><p>${escapeHtml(professionInfo.ask)}</p><p>${escapeHtml(copy.synonyms)}: ${escapeHtml(professionInfo.also)}.</p><p>${escapeHtml(copy.choose)}</p><p>${escapeHtml(copy.top15Hint)}</p>` : '';
      const advice = profession ? quoteGuide(profession.id, lang) : [];
      const adviceHtml = advice.map(({ title, text }) =>
        `<details data-quote-guide><summary>${escapeHtml(title)}</summary><p>${escapeHtml(text)}</p></details>`
      ).join('');
      const cityLinks = profession ? craftSeoCities(selected, lang) : [];
      // Offer a real route to nearby services even when the exact category is empty.
      const relatedGroups = [
        ['prof-plumber', 'prof-sewer-cleaning'], ['prof-painter', 'prof-painting'],
        ['prof-tiler', 'prof-tile-laying'], ['prof-locksmith', 'prof-door-lock'],
        ['prof-window-door', 'prof-metal-plastic'], ['prof-house-cleaning', 'prof-stairwell-cleaning'],
        ['prof-heating', 'prof-gas-water-heater', 'prof-gas-heater'],
        ['prof-apartment-renovation', 'prof-plasterer', 'prof-painting', 'prof-drywall', 'prof-flooring', 'prof-stretch-ceiling'],
        ['prof-house-construction', 'prof-masonry', 'prof-thermal-insulation'],
        ['prof-demolition-drill', 'prof-waste-removal', 'prof-day-labourer'],
        ['prof-electrician', 'prof-cctv-alarm'],
      ];
      const group = profession && new Set(relatedGroups.filter(ids => ids.includes(profession.id)).flat());
      const related = group && profession ? db.professions
        .filter(p => p.id !== profession.id && group.has(p.id) && professionSeo[p.id] && all.some(c => c.professionId === p.id))
        .flatMap(p => {
          const cities = craftSeoCities(all.filter(c => c.professionId === p.id), lang);
          return [
            { href: pathFor(professionPath(p.id)), label: p.id === 'prof-sewer-cleaning' ? sewerServiceLabel(lang) : p.name[lang] },
            ...cities.map(city => ({
              href: pathFor(categoryPath(city.id, p.id)),
              label: serviceInCity(p.id, p.name[lang], city.name, lang),
            })),
          ];
        }) : [];
      const locations = cityLinks.map(city => ({
        href: pathFor(categoryPath(city.id, profession!.id)),
        label: (sewerDirectory ? sewerServiceLabel(lang, city.name) : localService(profession!.name[lang], city.name, lang)) + (city.hasTop15 ? ' — TOP 15' : ''),
      }));
      const directory = profession ? { heading: directoryHeading, locations, related, contacts, advice } : undefined;
      const relatedNav = related.length ? `<nav aria-label="${escapeHtml(copy.related)}">${escapeHtml(copy.related)} · ${related.map(link => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`).join(' · ')}</nav>` : '';
      const cityHeading = sewerDirectory ? '' : `<h2>${escapeHtml(copy.citiesTitle)}</h2>`;
      const professionParent = isCategory && !emptyCategory && professionSeo[req.params.profession]
        ? '<p><a href="' + pathFor(professionPath(req.params.profession)) + '">' + escapeHtml(sewerDirectory ? sewerServiceLabel(lang) : professionLabel) + '</a></p>' : '';
      const cityNavigation = cityLinks.length ? `<nav aria-label="${escapeHtml(sewerDirectory ? sewerHeading : copy.citiesTitle)}">${cityHeading}<ul>${locations.map(link => `<li><a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a></li>`).join('')}</ul></nav>` : '';
      const guide = taskGuide(detail?.tasks ?? []);
      // Show only the hours published on the profile. Never infer missing days.
      const hours = daysOfWeek.flatMap(day => {
        const range = profile?.workingHours?.[day.key];
        if (!range || !parseWorkRange(range)) return [];
        const [opens, closes] = range.trim().split(/\s*[-–—]\s*/).map(time => time.padStart(5, '0'));
        return [{ label: day[lang], range, specification: {
          '@type': 'OpeningHoursSpecification', dayOfWeek: 'https://schema.org/' + day.en,
          // Google treats 00:00 to 00:00 as closed, even for a published 24-hour shift.
          opens, closes: closes !== '24:00' ? closes : opens === '00:00' ? '23:59' : '00:00',
        } }];
      });
      const hoursHtml = hours.length ? '<ul data-profile-hours>' + hours.map(entry =>
        `<li>${escapeHtml(entry.label)} ${escapeHtml(entry.range)}</li>`
      ).join('') + '</ul>' : '';
      const profileBody = profile && detail ? `<p><a href="${pathFor(categoryPath(profile.cityId, profile.professionId))}">${escapeHtml(detail.heading)}</a>${profile.isTop15 ? ' <span>TOP 15</span>' : ''}</p><p><span${containsSiteName(profile.description) ? ' data-nosnippet' : ''}>${escapeHtml(profile.description || '')}</span></p>${detail.phone ? `<p><a href="tel:${detail.phone}">${detail.phone}</a></p>` : ''}${hoursHtml}${guide}` : '';
      const heading = targetedCopy?.heading || cityHeadingText || directoryHeading || title;
      const renderedList = links ? `<ul>${links}</ul>` : '';
      const intro = profileBody || (sewerIntro ? `<p>${escapeHtml(sewerIntro)}</p>`
        : profession ? '' : `<p>${escapeHtml(description)}</p>`);
      const content = `<main style="max-width:512px;margin:auto;padding:24px"><a href="/">${homeLabel}</a><h1>${escapeHtml(heading)}</h1>${intro}${profile?.primaryPhotoUrl ? `<img src="${escapeHtml(publicImage(profile.primaryPhotoUrl, origin))}" alt="${escapeHtml(detail?.label)}" width="240" height="160" style="object-fit:contain;max-width:100%" />` : ''}${renderedList}${profession && !cityLinks.length ? `<p>${escapeHtml(copy.empty)}</p>` : ''}${professionParent}${cityNavigation}${relatedNav}${professionContent}${taskGuide(directoryTasks)}${adviceHtml}</main>`;
      const bootstrap = { directory, cityHeading: isCategory ? heading : undefined, language: basePath === '/' ? undefined : lang, screen: profile ? 'detail' : isCategory || profession ? 'results' : 'main', title, description, craftsman: profile || null, cityId: req.params.city, professionId: req.params.profession };
      const website = { '@type': 'WebSite', '@id': `${origin}/#website`, name: 'Master Boy', alternateName: ['მასტერ ბოი', 'MASTER_BOY'], url: `${origin}/`, inLanguage: 'ka' };
      const graph: unknown[] = [basePath === '/' ? website : { '@type': 'WebSite', '@id': website['@id'], url: website.url }, {
        '@type': profile ? 'WebPage' : 'CollectionPage', '@id': `${canonical}#webpage`, url: canonical,
        name: title, description, inLanguage: lang, isPartOf: { '@id': website['@id'] },
        ...(profile ? { mainEntity: { '@id': `${canonical}#craftsman` } }
          : contacts.length ? { mainEntity: { '@id': `${canonical}#craftsmen` } } : {}),
      }];
      if (profile) {
        graph.push({ '@type': 'LocalBusiness', '@id': `${canonical}#craftsman`, name: containsSiteName(profile.name) ? detail?.heading : profile.name, url: canonical,
          description: `${profile.professionName}, ${profile.cityName}. ${detail?.bio || ''}`,
          address: { '@type': 'PostalAddress', addressLocality: profile.cityName, addressCountry: 'GE' },
          areaServed: { '@type': 'City', name: profile.cityName },
          ...(detail?.phone ? { telephone: detail.phone } : {}),
          ...(hours.length ? { openingHoursSpecification: hours.map(entry => entry.specification) } : {}),
          ...(profile.primaryPhotoUrl ? { image: publicImage(profile.primaryPhotoUrl, origin) } : {}),
        });
      } else if (isCategory || (profession && contacts.length)) {
        graph.push({ '@type': 'ItemList', '@id': `${canonical}#craftsmen`, numberOfItems: ordered.length,
          itemListElement: ordered.map((c, index) => {
            const url = origin + pathFor(profilePath(c));
            const name = containsSiteName(c.name) ? localService(c.professionName, c.cityName, lang) : c.name;
            const telephone = contacts[index].phone;
            return {
              '@type': 'ListItem', position: index + 1, name, url,
              ...(telephone ? { item: {
                '@type': 'LocalBusiness', '@id': url + '#craftsman', name, url, telephone,
                address: { '@type': 'PostalAddress', addressLocality: c.cityName, addressCountry: 'GE' },
                areaServed: c.cityName,
              } } : {}),
            };
          }),
        });
      }
      if (profile || isCategory || profession) {
        graph.push({ '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: homeLabel, item: `${origin}/` },
          ...((profile || isCategory) ? [{
            '@type': 'ListItem', position: 2, name: profile?.professionName || professionLabel,
            item: origin + pathFor(professionPath(profile?.professionId || req.params.profession)),
          }] : []),
          ...(profile ? [{
            '@type': 'ListItem', position: 3, name: profile.cityName,
            item: origin + pathFor(categoryPath(profile.cityId, profile.professionId)),
          }] : []),
          { '@type': 'ListItem', position: profile ? 4 : isCategory ? 3 : 2, name: (containsSiteName(profile?.name) ? detail?.heading : profile?.name) || cityHeadingText || directoryHeading || title, item: canonical },
        ] });
      }
      let html = pageMetadata(template, title, description, canonical, publicImage(profile?.primaryPhotoUrl, origin), graph, lang);
      if (emptyCategory) {
        res.set('X-Robots-Tag','noindex');
        html=html.replace('content="index, follow, max-image-preview:large"', 'content="noindex, follow"');
      }
      if (req.path === '/') {
        // These same profession links remain available in MainScreen after React loads.
        const directory = `<nav aria-label="ხელოსნების პროფესიები"><details><summary>ყველა პროფესიის ნახვა</summary>${db.professions.filter(p => professionSeo[p.id]).map(p => `<p><a href="${professionPath(p.id)}">${escapeHtml(p.name.ka)}</a></p>`).join('')}</details></nav>`;
        const catalogLinks = activeCatalogs().map(screen => `<a href="${catalogSeo[screen].path}">${escapeHtml(catalogSeo[screen].ka.title)}</a>`).join(' · ');
        html = html.replace(/(<p id="mb-home-summary"[^>]*>)[^<]*/, (_, start) => start + escapeHtml(home.desc))
          .replace('<div id="mb-connection-notice"', () => `${directory}${catalogLinks}<a href="/platform-info">კომპანიის ინფორმაცია და პირობები</a><div id="mb-connection-notice"`)
          .replace('<script src="/app-bootstrap.js"></script>', () => `<script type="application/json" id="mb-public-page">${json(bootstrap)}</script><script src="/app-bootstrap.js"></script>`);
      } else {
        html = html.replace(/<div id="root">[\s\S]*?<script src="\/app-bootstrap.js"><\/script>/, () => `<div id="root">${content}</div><script type="application/json" id="mb-public-page">${json(bootstrap)}</script><script src="/app-bootstrap.js"></script>`);
      }
      if (basePath !== '/') {
        const alternates = [...craftSeoLanguages.map(language => `<link rel="alternate" hreflang="${language}" href="${escapeHtml(origin + localizedCraftPath(basePath, language))}" />`), `<link rel="alternate" hreflang="x-default" href="${escapeHtml(origin + basePath)}" />`].join('');
        const languageNav = `<nav aria-label="${escapeHtml(copy.languages)}">${craftSeoLanguages.map(language => `<a href="${localizedCraftPath(basePath, language)}" lang="${language}" hreflang="${language}">${{ka:'ქართული',ru:'Русский',en:'English'}[language]}</a>`).join(' · ')}</nav>`;
        html = html.replace('</head>', () => `${alternates}</head>`);
        // Visible links and service descriptions are served identically to people and crawlers.
        html = html.replace(/<div id="root">[\s\S]*?<script src="\/app-bootstrap.js"><\/script>/, () => `<div id="root">${languageNav}${content}</div><script type="application/json" id="mb-public-page">${json(bootstrap)}</script><script src="/app-bootstrap.js"></script>`);
      }
      res.set('Cache-Control', 'no-cache').type('html').send(html);
    } catch (error) { next(error); }
  });
  return router;
}
