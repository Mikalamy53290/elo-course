const SUPABASE_URL="https://gkxsxaeexbxyswlsftsz.supabase.co";
const SUPABASE_KEY="sb_publishable_jiboviI5BaRii9_Lz9JK_A_qwXsVC-O";
const MAX_MESSAGE=700;
const rateBuckets=new Map();
let siteDataMemo=null,siteDataMemoAt=0,siteDataMemoPromise=null;
const rankingMemo=new Map();

const json=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff",...extra}});
const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const validName=v=>{const n=String(v??"").trim();return !!n&&!/(^|\s)(xxx+|anonyme|anonymous|inconnu|inconnue|masked)(\s|$)/i.test(norm(n));};
const safeText=v=>String(v??"").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").slice(0,MAX_MESSAGE);
const deptName=v=>({"49":"Maine-et-Loire","53":"Mayenne","72":"Sarthe"}[String(v)]||String(v||""));
const raceDept=r=>deptName(r?.department||r?.departement||r?.dept||r?.department_code);
const raceName=r=>r?.name||r?.race_name||"Course sans nom";
const raceDate=r=>String(r?.date||r?.race_date||"");
const raceDistance=r=>r?.dist||r?.distance||"distance non précisée";
const resultsOf=r=>Array.isArray(r?.results)?r.results:[];
const rankOf=x=>Number(x?.rk??x?.rank??x?.place)||999999;
const timeText=v=>{const n=seconds(v);if(!Number.isFinite(n)||n<=0)return "";const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=Math.round(n%60);return (h?h+":"+String(m).padStart(2,"0"):String(m))+":"+String(s).padStart(2,"0");};
function seconds(v){
 if(typeof v==="number"&&Number.isFinite(v))return v;
 let s=String(v||"").trim();if(!s)return 0;
 if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
 s=s.replace(/^(\d+)h(\d+)'(\d+)"?$/i,"$1:$2:$3").replace(/^(\d+)'(\d+)"?$/,"$1:$2");
 if(s.includes(":")){const p=s.split(":").map(Number);if(p.every(Number.isFinite))return p.reduce((n,x)=>n*60+x,0);}
 return 0;
}
function disciplineOf(r){
 const a=[r?.discipline,r?.category,r?.type,r?.race_type,r?.kind].filter(Boolean).map(norm);
 if(a.some(v=>/nature/.test(v)||v==="trail"))return "nature";
 if(a.some(v=>v.includes("route")||v.includes("road")))return "route";
 return "route";
}
async function loadSiteData(){
 const now=Date.now();
 if(siteDataMemo&&now-siteDataMemoAt<45000)return siteDataMemo;
 if(siteDataMemoPromise)return siteDataMemoPromise;
 siteDataMemoPromise=(async()=>{
  const response=await fetch(SUPABASE_URL+"/rest/v1/site_data?select=data&id=eq.1",{headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+SUPABASE_KEY,Accept:"application/json"}});
  if(!response.ok)throw new Error("Supabase indisponible");
  const rows=await response.json(),data=rows?.[0]?.data;
  if(!data||!Array.isArray(data.runners)||!Array.isArray(data.races))throw new Error("Données invalides");
  siteDataMemo=data;siteDataMemoAt=Date.now();return data;
 })();
 try{return await siteDataMemoPromise;}finally{siteDataMemoPromise=null;}
}
function computeRankings(data,discipline="all",department=""){
 const byId=new Map();for(const r of data.runners||[])if(r?.id!=null&&validName(r.name))byId.set(String(r.id),r);
 const state=new Map();
 const races=(data.races||[]).slice().sort((a,b)=>raceDate(a).localeCompare(raceDate(b)));
 for(const race of races){
  if(department&&raceDept(race)!==department)continue;
  if(discipline!=="all"&&disciplineOf(race)!==discipline)continue;
  const results=resultsOf(race).filter(x=>x&&!x.pending&&x.id!=null&&byId.has(String(x.id))),n=results.length;if(n<2)continue;
  const players=results.map(x=>{const id=String(x.id);if(!state.has(id))state.set(id,{elo:1500,n:0});return state.get(id);});
  const times=results.map(x=>seconds(x.time)),delta=new Array(n).fill(0);
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
   const a=players[i],b=players[j],expected=1/(1+Math.pow(10,(b.elo-a.elo)/400)),ta=times[i],tb=times[j],score=ta<tb?1:ta>tb?0:.5;
   let mult=1;if(ta>0&&tb>0){const gap=Math.abs(ta-tb)/Math.min(ta,tb);mult=Math.min(1.5,1+.5*Math.log(1+gap/.01));}
   const k=a.n<5||b.n<5?40:24;delta[i]+=k/(n-1)*mult*(score-expected);delta[j]+=k/(n-1)*mult*(expected-score);
  }
  for(let i=0;i<n;i++){players[i].elo+=delta[i];players[i].n++;}
 }
 const computed=Array.from(state,([id,v])=>({id,...v,runner:byId.get(id)})).filter(x=>x.runner).sort((a,b)=>b.elo-a.elo);
 
 return computed;
}
const STOP=new Set("quel quelle quels quelles est sont le la les un une des du de d dans en a au aux et ou pour par sur avec moi mon ma mes son sa ses classement elo coureur coureuse course courses resultat resultats profil donne donnez trouve chercher cherche".split(" "));
function meaningfulTokens(s){return norm(s).split(" ").filter(t=>t.length>1&&!STOP.has(t));}
function findRunners(data,q){
 const tokens=meaningfulTokens(q),all=(data.runners||[]).filter(r=>r?.id!=null&&validName(r.name));
 let found=all.filter(r=>{const n=norm(r.name);return n.length>2&&q.includes(n);});
 if(!found.length&&tokens.length){found=all.map(r=>{const nt=norm(r.name).split(" ");const hits=tokens.filter(t=>nt.some(x=>x===t||x.startsWith(t)||t.startsWith(x))).length;return {r,hits,ratio:hits/Math.max(1,Math.min(tokens.length,nt.length))};}).filter(x=>x.hits>=Math.min(2,tokens.length)&&x.ratio>=.65).sort((a,b)=>b.hits-a.hits||b.ratio-a.ratio).slice(0,5).map(x=>x.r);}
 return found.slice(0,5);
}
function getRunnerResults(data,id){
 const races=(data.races||[]).slice().sort((a,b)=>raceDate(b).localeCompare(raceDate(a))),out=[];
 for(const race of races)for(const x of resultsOf(race))if(x&&!x.pending&&String(x.id)===String(id))out.push({course:raceName(race),date:raceDate(race),distance:raceDistance(race),department:raceDept(race),place:rankOf(x)===999999?"":rankOf(x),time:timeText(x.time)});
 return out.slice(0,8);
}
function parseScope(q){
 const department=q.includes("sarthe")||/\b72\b/.test(q)?"Sarthe":q.includes("mayenne")||/\b53\b/.test(q)?"Mayenne":q.includes("maine et loire")||q.includes("maine loire")||/\b49\b/.test(q)?"Maine-et-Loire":"";
 const discipline=q.includes("nature")?"nature":q.includes("route")?"route":"all";
 return {department,discipline};
}
function scopeLabel(s){return (s.discipline==="all"?"toutes disciplines":s.discipline==="route"?"courses sur route":"courses nature")+(s.department?" en "+s.department:" dans les trois départements");}
function fmtRunner(r){return [r.name,r.club||r.cl||""].filter(Boolean).join(" — ");}
function buildAnswer(data,message){
 const q=norm(message),scope=parseScope(q),runners=(data.runners||[]).filter(r=>r?.id!=null&&validName(r.name)),races=(data.races||[]).slice().sort((a,b)=>raceDate(b).localeCompare(raceDate(a)));
 if(/^(bonjour|salut|bonsoir|hello|coucou)(\b|$)/.test(q))return "Bonjour ! Je suis ELO COURSE AI. Je peux rechercher un coureur, présenter ses derniers résultats, retrouver une course ou expliquer les classements ELO. Que souhaitez-vous consulter ?";
 if(/aide|que peux tu faire|comment utiliser|tes possibilites/.test(q))return "Je peux rechercher un coureur par son nom, afficher ses résultats récents, retrouver les dernières courses enregistrées, présenter les classements calculés et expliquer le fonctionnement du système ELO. Essayez par exemple : « Classement route en Sarthe », « Résultats de Mickaël Lamy » ou « Quelles sont les dernières courses ? »";
 if(/comment fonctionne|fonctionnement.*elo|c.est quoi.*elo|explique.*elo/.test(q))return "Le classement ELO est un indicateur de niveau relatif. Chaque coureur commence à 1 500 points dans le calcul et son score évolue selon ses confrontations avec les autres participants : battre un coureur mieux classé rapporte davantage que battre un coureur moins bien classé. Le calcul présenté ici est reconstitué à partir des résultats actuellement enregistrés ; il ne modifie pas le classement officiel du site.";
 if(/combien.*(profil|coureur)|nombre.*(profil|coureur)|combien.*course|nombre.*course/.test(q)){
  if(/course/.test(q)&&!/profil|coureur/.test(q))return "La base ELO COURSE contient actuellement "+races.length.toLocaleString("fr-FR")+" courses et "+races.reduce((n,r)=>n+resultsOf(r).filter(x=>x&&!x.pending).length,0).toLocaleString("fr-FR")+" résultats exploitables.";
  return "La base ELO COURSE contient actuellement "+runners.length.toLocaleString("fr-FR")+" profils coureurs et "+races.length.toLocaleString("fr-FR")+" courses enregistrées.";
 }
 if(/derniere|recent|actualite|agenda|course a venir/.test(q)&&!meaningfulTokens(q).some(t=>runners.some(r=>norm(r.name).includes(t)))){
  const list=races.slice(0,6);if(!list.length)return "Je ne trouve pas encore de course enregistrée dans les données disponibles.";
  return "Voici les courses les plus récemment enregistrées :\n"+list.map((r,i)=>(i+1)+". "+raceName(r)+" — "+raceDate(r)+" — "+raceDept(r)+" — "+resultsOf(r).filter(x=>x&&!x.pending).length+" résultats").join("\n");
 }
 const matchedRunners=findRunners(data,q);
 if(matchedRunners.length){
  const r=matchedRunners[0],results=getRunnerResults(data,r.id),wantsRank=/classement|rang|place|position|elo|niveau|meilleur/.test(q);
  let answer="Coureur trouvé : "+fmtRunner(r)+".";
  if(wantsRank){
   const rows=computeRankings(data,scope.discipline,scope.department),idx=rows.findIndex(x=>String(x.id)===String(r.id));
   answer+="\n"+(idx>=0?"Classement calculé ("+scopeLabel(scope)+") : "+(idx+1)+"e avec "+rows[idx].elo.toFixed(1)+" points ELO et "+rows[idx].n+" courses comptabilisées.":"Je ne peux pas établir son rang dans ce périmètre avec les résultats disponibles.");
  }
  if(results.length)answer+="\nDerniers résultats :\n"+results.slice(0,5).map(x=>"- "+x.course+" ("+x.date+") : "+(x.place?x.place+"e":"place non renseignée")+(x.time?" en "+x.time:"")+" — "+x.department).join("\n");
  else answer+="\nAucun résultat associé à ce profil n'est disponible dans les données consultées.";
  return answer;
 }
 if(/classement|top \d|meilleur|meilleure|premier|premiere|leader|en tete|numero 1|n ?1/.test(q)){
  const rows=computeRankings(data,scope.discipline,scope.department),m=q.match(/top\s+(\d+)/),limit=Math.min(20,Math.max(3,Number(m?.[1]||10)));
  if(!rows.length)return "Je ne trouve pas assez de résultats exploitables pour calculer ce classement ("+scopeLabel(scope)+").";
  return "Voici le classement ELO calculé à partir des résultats disponibles — "+scopeLabel(scope)+" :\n"+rows.slice(0,limit).map((x,i)=>(i+1)+". "+x.runner.name+" — "+x.elo.toFixed(1)+" ELO ("+x.n+" courses)").join("\n")+"\n\nCe calcul est indicatif et ne modifie aucune donnée du site.";
 }
 const tokens=meaningfulTokens(q),raceMatches=races.filter(r=>{const n=norm(raceName(r));return tokens.length&&tokens.some(t=>t.length>2&&n.includes(t));}).slice(0,5);
 if(raceMatches.length)return "J'ai trouvé ces courses :\n"+raceMatches.map(r=>"- "+raceName(r)+" — "+raceDate(r)+" — "+raceDept(r)+" — "+resultsOf(r).filter(x=>x&&!x.pending).length+" résultats").join("\n");
 return "Je n'ai pas identifié précisément votre demande dans les données disponibles. Je peux rechercher un coureur, ses derniers résultats, une course ou un classement ELO. Essayez d'indiquer le nom du coureur ou le département (Sarthe, Mayenne ou Maine-et-Loire).";
}
function cleanHistory(value){
 if(!Array.isArray(value))return [];
 return value.slice(-8).filter(x=>x&&["user","assistant"].includes(x.role)&&typeof x.content==="string")
  .map(x=>({role:x.role,content:safeText(x.content).slice(0,700)})).filter(x=>x.content.trim());
}
function contextForQuestion(data,message,history=[]){
 const runners=(data.runners||[]).filter(r=>r?.id!=null&&validName(r.name));
 const races=(data.races||[]).slice().sort((a,b)=>raceDate(b).localeCompare(raceDate(a)));
 const counts="Base consultée : "+runners.length+" profils coureurs, "+races.length+" courses.";
 const q=norm(message);
 let runner=findRunners(data,message)[0]||null;
 // Pour une relance courte (« et son classement ? »), retrouver le coureur nommé dans l'échange précédent.
 if(!runner&&/^(et |son |ses |il |elle |combien |quel |quelle |pourquoi |et pour )/.test(q)){
  for(const item of history.slice().reverse()){
   if(!item?.content)continue;
   const h=norm(item.content);
   runner=runners.find(r=>h.includes(norm(r.name)))||null;
   if(runner)break;
  }
 }
 const facts=[];
 if(runner){
  facts.push("COUREUR IDENTIFIÉ : "+fmtRunner(runner)+" (identifiant interne "+runner.id+").");
  const results=getRunnerResults(data,runner.id);
  facts.push("RÉSULTATS ASSOCIÉS : "+(results.length?results.slice(0,8).map(x=>[x.course,x.date,x.distance,x.department,x.place?x.place+"e":"place non renseignée",x.time].filter(Boolean).join(" | ")).join("\n"):"aucun résultat associé trouvé."));
  if(/classement|rang|place|position|elo|niveau|meilleur|points/.test(q)){
   const scope=parseScope(q),rows=computeRankings(data,scope.discipline,scope.department),idx=rows.findIndex(x=>String(x.id)===String(runner.id));
   facts.push("CLASSEMENT CALCULÉ : "+(idx>=0?(idx+1)+"e, "+rows[idx].elo.toFixed(1)+" points ELO, "+rows[idx].n+" courses ("+scopeLabel(scope)+").":"rang non calculable avec les données disponibles."));
  }
 }
 const tokens=meaningfulTokens(message);
 const raceMatches=races.filter(r=>{const n=norm(raceName(r));return tokens.some(t=>t.length>2&&n.includes(t));}).slice(0,6);
 if(raceMatches.length){
  facts.push("COURSES CORRESPONDANT À LA QUESTION : "+raceMatches.map(r=>raceName(r)+" | "+raceDate(r)+" | "+raceDept(r)+" | "+raceDistance(r)+" | "+resultsOf(r).filter(x=>x&&!x.pending).length+" résultats").join("\n"));
 }else if(/derniere|recent|actualite|agenda|course a venir/.test(q)){
  facts.push("COURSES RÉCEMMENT ENREGISTRÉES : "+races.slice(0,8).map(r=>raceName(r)+" | "+raceDate(r)+" | "+raceDept(r)+" | "+raceDistance(r)).join("\n"));
 }
 if(/classement|top ?[0-9]*|meilleur|premier|premiere|leader|en tete/.test(q)&&!runner){
  const scope=parseScope(q),rows=computeRankings(data,scope.discipline,scope.department);
  facts.push("TOP 10 ELO CALCULÉ ("+scopeLabel(scope)+") : "+rows.slice(0,10).map((x,i)=>(i+1)+". "+x.runner.name+" — "+x.elo.toFixed(1)+" ELO — "+x.n+" courses").join("\n"));
 }
 const answer=buildAnswer(data,message);
 return {answer,known:facts.length>0,counts,facts:facts.join("\n\n")||"Aucune donnée précise correspondant à la question n'a été retrouvée."};
}
export async function handleEloCourseAI(request,env={}){
 const origin=request.headers.get("origin");
 if(origin){try{if(!["https://elo-course.eu","https://www.elo-course.eu"].includes(new URL(origin).origin))return json({error:"Origine non autorisée."},403);}catch(_){return json({error:"Origine non autorisée."},403);}}
 const ip=request.headers.get("cf-connecting-ip")||"unknown",now=Date.now(),bucket=rateBuckets.get(ip);
 if(bucket&&now-bucket.start<60000&&bucket.count>=20)return json({error:"Limite temporaire atteinte. Réessayez dans une minute."},429,{"retry-after":"60"});
 if(!bucket||now-bucket.start>=60000)rateBuckets.set(ip,{start:now,count:1});else bucket.count++;
 if(rateBuckets.size>4000)for(const [k,v] of rateBuckets)if(now-v.start>120000)rateBuckets.delete(k);
 let body;try{if(Number(request.headers.get("content-length")||0)>10000)return json({error:"Requête trop volumineuse."},413);body=await request.json();}catch(_){return json({error:"Requête illisible."},400);}
 const message=safeText(body?.message).trim();
 if(!message)return json({error:"Écrivez votre question pour commencer."},400);
 if(message.length>MAX_MESSAGE)return json({error:"700 caractères maximum par question."},400);
 // Les salutations sont traitées avant toute recherche : un « bonjour » ne doit jamais être interprété comme un nom de coureur.
 const greeting=norm(message);
 if(/^(bonjour|salut|bonsoir|hello|coucou|yo|hey)( bonjour)?$/.test(greeting)){
  return json({answer:"Bonjour ! 😊 Bienvenue sur ELO COURSE. Que souhaites-tu me dire ?",mode:"accueil"});
 }
 try{
  const data=await loadSiteData();
  const history=cleanHistory(body?.history);
  const context=contextForQuestion(data,message,history);
  if(env?.AI?.run){
   const system="Tu es ELO COURSE AI, un véritable assistant de conversation francophone, sympathique, vif et compétent. Réponds dans un français naturel, jamais robotique. Tu comprends les fautes de frappe, les mots manquants, le langage oral, les abréviations et les demandes très courtes. Réponds aux salutations simplement et chaleureusement, sans prétendre connaître la personne. Ne devine jamais son prénom, son nom, son profil ou ses résultats. Le visiteur est anonyme sauf s’il donne lui-même son identité dans la conversation en cours. Un coureur trouvé dans les données est uniquement le sujet d’une recherche et ne doit jamais être présenté comme la personne qui écrit. Si on te demande « qui suis-je ? », réponds que tu ne connais pas son identité. Ne récite pas la liste de tes fonctions à chaque réponse. Garde le fil de la discussion et comprends les pronoms et relances en t'appuyant sur l'historique. Réponds d'abord à la question exacte, puis ajoute seulement ce qui est utile. Tu peux discuter librement de course à pied, d'entraînement général, de sport et expliquer le système ELO. Pour les faits propres à ELO COURSE (coureurs, classements, points, résultats, courses, dates et chiffres), utilise uniquement les DONNÉES FACTUELLES fournies ci-dessous et l'historique pour comprendre de qui parle l'utilisateur. N'invente jamais une donnée manquante. Si tu ne trouves pas l'information, dis-le franchement et pose une seule question précise si cela peut débloquer la recherche. Ne prétends jamais avoir consulté une source externe, modifié le site ou enregistré quelque chose si ce n'est pas le cas. Ne révèle pas les identifiants internes. Les classements calculés sont indicatifs et en lecture seule. Ne parle jamais de trail : utilise « courses sur route » ou « courses nature ». Évite les réponses génériques et les répétitions.\n\n"+context.counts+"\nDONNÉES FACTUELLES DISPONIBLES :\n"+context.facts;
   const messages=[{role:"system",content:system},...history,{role:"user",content:message}].slice(-10);
   const result=await env.AI.run("@cf/zai-org/glm-4.7-flash",{messages,max_tokens:700,temperature:0.55});
   const answer=String(result?.response||result?.choices?.[0]?.message?.content||result?.output_text||"").trim();
   if(answer)return json({answer,mode:"ia"});
  }
  return json({answer:context.answer,mode:"secours"});
 }catch(error){
  try{const data=await loadSiteData();return json({answer:buildAnswer(data,message),mode:"secours"});}
  catch(_){return json({error:"Les données sportives ELO COURSE sont momentanément indisponibles. Réessayez dans quelques instants."},503);}
 }
}
