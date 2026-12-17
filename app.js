(function(){
var TEST_BUILD=false; // Synchronisation Supabase activee.
var SUPABASE_URL="https://gkxsxaeexbxyswlsftsz.supabase.co",SUPABASE_KEY="sb_publishable_jiboviI5BaRii9_Lz9JK_A_qwXsVC-O";
var sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY),remoteReady=false,saveTimer=null,saveInFlight=false,siteDataExtra={},siteDataRevision=null,siteDataLoaded=false,siteDataLoading=null,siteDataError=null,editorialNewsAdminCache=[],editorialNewsAdminLoading=false;
// Cache ELO : les calculs coûteux sont réutilisés tant que les résultats ne changent pas.
var eloCache={},eloFingerprint=null,eloVersion=0,eloWorker=null,eloWorkerUrl=null,eloWorkerFailed=false,eloPending={},profileRankCacheState=null,profileRankCacheRunners=null,profileRankCacheValue=null,boardCacheState=null,boardCacheRunners=null,boardCacheValue={},fightMetricCacheState=null,fightMetricCache={},authUser=null,linkedRunner=null,pendingRunner=null,elocoinsBalance=0,referralCode='',referralUsageCount=0,avatarMap={},runnerDetails={},socialBusy=false;
function invalidateEloCache(){
  // Invalider tout calcul éventuellement démarré avant la fin du chargement Supabase.
  eloVersion++;
  eloCache={};eloPending={};eloFingerprint=null;ALL={};
  boardCacheState=null;boardCacheRunners=null;boardCacheValue={};
  profileRankCacheState=null;profileRankCacheRunners=null;profileRankCacheValue=null;
}

var profileResultExclusions=[],profileExclusionsLoaded=false;
function isProfileResultExcluded(runnerId,raceId){return profileResultExclusions.some(function(x){return String(x.runner_id)===String(runnerId)&&String(x.race_id)===String(raceId);});}
var seoRankRefreshInFlight=false,seoRankRefreshPending=false;
async function refreshSeoRankCache(){
  if(seoRankRefreshInFlight){seoRankRefreshPending=true;return;}
  var sessionResult;
  try{sessionResult=await sb.auth.getSession();}catch(authError){console.warn("Vérification administrateur du cache ELO impossible :",authError);return;}
  var session=sessionResult&&sessionResult.data&&sessionResult.data.session;
  if(!session||!session.user||session.user.id!==ADMIN_AUTH_USER_ID)return;
  if(!siteDataRevision||!Array.isArray(S.runners)||!Array.isArray(S.races))return;
  seoRankRefreshInFlight=true;
  var sourceUpdatedAt=siteDataRevision;
  try{
    var runnersSnapshot=JSON.parse(JSON.stringify(S.runners));
    var racesSnapshot=JSON.parse(JSON.stringify(S.races));
    // Le cache SEO ne calcule que les coureurs ayant donné leur accord explicite.
    // En cas d'échec de lecture du consentement, on interrompt le calcul (fail closed).
    var consentResult=await sb.rpc("elo_seo_admin_runner_ids");
    if(!consentResult||consentResult.error||!Array.isArray(consentResult.data)) {
      throw new Error("Impossible de vérifier les consentements de publication. Aucun classement SEO ne sera recalculé.");
    }
    var consentedRunnerIds={};
    consentResult.data.forEach(function(row){
      if(row&&row.runner_id!=null)consentedRunnerIds[String(row.runner_id)]=true;
    });
    runnersSnapshot=runnersSnapshot.filter(function(r){
      return r&&r.id!=null&&consentedRunnerIds[String(r.id)]===true;
    });
    var existing=await sb.rpc("elo_seo_get_rank_cache");
    var currentRows=existing&&!existing.error&&Array.isArray(existing.data)?existing.data:[];
    var requiredScopes=["general","route","nature","route-sarthe","route-mayenne","route-maine-et-loire","nature-sarthe","nature-mayenne","nature-maine-et-loire"];
    var complete=requiredScopes.every(function(key){return currentRows.some(function(row){return row.scope_key===key;});});
    if(complete&&currentRows.every(function(row){return row.is_current===true;}))return;

    if(!window.Worker||!window.Blob||!window.URL||!URL.createObjectURL)throw new Error("Calcul en arrière-plan indisponible sur ce navigateur.");
    var runnerMap={};
    var validRunnerIds={};
    runnersSnapshot.forEach(function(r){
      if(r&&r.id&&!isAnonymousRunnerName(r.name)){
        validRunnerIds[String(r.id)]=true;
        runnerMap[String(r.id)]={name:String(r.name||"")};
      }
    });
    function allowedDepartment(c){
      var raw=String(c&&(c.department||c.departement||c.dept)||"").trim();
      if(!raw){
        var place=String(c&&(c.city||c.commune||c.town||c.location)||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
        if(place==="doue la fontaine"||place==="doue-en-anjou")raw="49";
      }
      return raw==="49"||raw==="53"||raw==="72"||/maine[- ]et[- ]loire|mayenne|sarthe/i.test(raw);
    }
    // Filtre propre au cache SEO ELO : ne touche ni aux résultats source,
    // ni à l'agenda, ni au classement calculé dans l'application.
    var specs=[
      {key:"general",scope:"all"},
      {key:"route",scope:"route"},
      {key:"nature",scope:"nature"},
      {key:"route-sarthe",scope:"route|Sarthe"},
      {key:"route-mayenne",scope:"route|Mayenne"},
      {key:"route-maine-et-loire",scope:"route|Maine-et-Loire"},
      {key:"nature-sarthe",scope:"nature|Sarthe"},
      {key:"nature-mayenne",scope:"nature|Mayenne"},
      {key:"nature-maine-et-loire",scope:"nature|Maine-et-Loire"}
    ];
    function buildRacePayload(scope){
      return racesSnapshot.filter(function(c){return c&&allowedDepartment(c)&&inScope(c,scope);}).map(function(c){
        return {
          id:c.id||"",
          date:c.date||"",
          name:c.name||c.nom||c.event||"",
          nom:c.nom||"",
          type:c.type||c.discipline||c.category||c.race_type||c.kind||"",
          discipline:c.discipline||"",
          category:c.category||"",
          race_type:c.race_type||"",
          kind:c.kind||"",
          department:c.department||c.departement||c.dept||"",
          city:c.city||c.commune||c.town||c.location||"",
          dist:c.dist||c.distance||"",
          distance:c.distance||"",
          elo_mode:c.elo_mode||"",
          results:(Array.isArray(c.results)?c.results:[]).filter(function(x){return x&&validRunnerIds[String(x.id)];}).map(function(x){return {id:x.id||null,time:x.time,rk:x.rk,pending:!!x.pending};})
        };
      });
    }
    var workerSource="var runCompute=("+computeEloWorker.toString()+");var runnerMap={};self.onmessage=function(event){var d=event.data||{};if(d.type==='init'){runnerMap=d.runners||{};self.postMessage({type:'ready'});return;}try{var state=runCompute({scope:d.scope,races:d.races||[]});var rows=[];Object.keys(state).forEach(function(k){var id=k.slice(0,k.lastIndexOf('|'));var p=state[k],runner=runnerMap[id];if(runner&&p&&p.n>=1)rows.push({runner_id:id,elo:p.elo,races:p.n});});rows.sort(function(x,y){return y.elo-x.elo;});self.postMessage({type:'done',key:d.key,rows:rows.slice(0,50)});}catch(error){self.postMessage({type:'error',message:String(error&&error.message||error)});}};";
    var workerUrl=URL.createObjectURL(new Blob([workerSource],{type:"text/javascript"}));
    var worker=new Worker(workerUrl);
    var boards={};
    var index=0;
    var computed=await new Promise(function(resolve,reject){
      function sendNext(){
        if(index>=specs.length){worker.terminate();URL.revokeObjectURL(workerUrl);resolve(boards);return;}
        var spec=specs[index];
        worker.postMessage({type:"calc",key:spec.key,scope:spec.scope,races:buildRacePayload(spec.scope)});
      }
      worker.onmessage=function(event){
        var result=event.data||{};
        if(result.type==="ready"){sendNext();return;}
        if(result.type==="error"){worker.terminate();URL.revokeObjectURL(workerUrl);reject(new Error(result.message||"Erreur de calcul ELO"));return;}
        if(result.type==="done"){
          boards[result.key]=result.rows||[];
          index++;
          sendNext();
        }
      };
      worker.onerror=function(){worker.terminate();URL.revokeObjectURL(workerUrl);reject(new Error("Le calcul ELO en arrière-plan a échoué."));};
      worker.postMessage({type:"init",runners:runnerMap});
    });
    var published=await sb.rpc("elo_seo_publish_rank_cache",{p_boards:computed,p_source_updated_at:sourceUpdatedAt});
    if(published.error)throw published.error;
    console.info("Cache SEO des neuf classements ELO actualisé.");
  }catch(error){
    console.warn("Actualisation du cache SEO ELO reportée :",error&&error.message?error.message:error);
  }finally{
    seoRankRefreshInFlight=false;
    if(seoRankRefreshPending){seoRankRefreshPending=false;refreshSeoRankCache();}
  }
}
var accountPopoverOpen=false,accountMode="signup",upcomingCourses=[],raceListScrollY=0,raceListScrollOpen=null,privateRunnerDetails={},raceListCache=null,raceListCacheRaces=null,raceListCacheRunners=null,raceCitiesLoaded=false,raceCitiesLoading=null,pendingAccountsHtml=null,pendingAccountsLoaded=false,pendingAccountsLoading=false;
function localDayKey(){var d=new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function rememberDailyLogin(){try{localStorage.setItem("elo-course-auth-day",localDayKey())}catch(e){}}
var KEY="elo-site-v2",UI_KEY="elo-course-ui-v1",MINR=1,ADMIN_AUTH_USER_ID="26789cc4-2ac3-4129-95c8-2234b1dc748d",ALL={},CONTACT="mimi.6q@live.fr";
var CATS=["CA","JU","ES","SE","M0","M1","M2","M3","M4","M5","M6","M7","M8","M9","M10"];
var DISTS=["5 km","10 km","Semi-marathon","Marathon"],TRAIL=["Trail court","Trail moyen","Trail long"];
var S={runners:[],races:[],chronos:[],me:null,view:"rank",dist:"Semi-marathon",group:"all",rankPage:1,rankMode:"all",catSel:""},msg={};
try{var sharedCourseParam=new URLSearchParams(window.location.search).get("course");if(sharedCourseParam){S.open=sharedCourseParam;S.view="races";}}catch(ignoreSharedCourse){}
S.chronos=S.chronos||[];
var adminModeExplicit=false;var adminLoginRequested=false;try{adminLoginRequested=new URLSearchParams(window.location.search).get("admin")==="1";}catch(ignoreAdminParam){}
var newsAdminRoute=false;try{newsAdminRoute=new URLSearchParams(window.location.search).get("newsadmin")==="1";}catch(ignoreNewsAdminParam){}
var s=null; // Les données de référence sont chargées depuis Supabase, pas recopiées dans le stockage du navigateur.
if(!s)S.dist="all";S.test=false;S.rankMode=S.rankMode||"all";S.rankClass=S.rankClass||"all";S.catSel=S.catSel||"";var initialViewParam="";try{initialViewParam=new URLSearchParams(window.location.search).get("view")||"";}catch(ignoreInitialView){}var validInitialViews=["rank","races","me","help","chrono","organizer","upcoming","live","ghost"];S.view=newsAdminRoute?"newsadmin":(sharedCourseParam?"races":(validInitialViews.indexOf(initialViewParam)>=0?initialViewParam:"accueil"));S.admin=false;S.trash=Array.isArray(S.trash)?S.trash:[];S.q="";S.rankPage=Math.max(1,Number(S.rankPage)||1);S.raceResultsPage=1;S.raceResultsQuery="";S.open=sharedCourseParam||null;S.publicProfile=S.publicProfile||null;S.likes=S.likes||{};S.liked=S.liked||{};try{var sharedProfileParam=new URLSearchParams(String(window.location.hash||'').replace(/^#/,'')).get('profil');if(sharedProfileParam){S.publicProfile=sharedProfileParam;S.view='rank';}}catch(ignoreSharedProfile){}
if(!S.gsex&&!S.gcat&&S.group&&S.group!=="all"){var oldGroup=S.group.split("|");if(oldGroup.length===1)S.gsex=oldGroup[0];else{S.gsex=oldGroup[0]==="*"?"all":oldGroup[0];S.gcat=oldGroup[1];}}
try{var savedUi=JSON.parse(localStorage.getItem(UI_KEY)||"null");if(savedUi){if(typeof savedUi.rankClass==="string")S.rankClass=savedUi.rankClass;if(typeof savedUi.rankMode==="string")S.rankMode=savedUi.rankMode;if(typeof savedUi.group==="string")S.group=savedUi.group;if(typeof savedUi.dist==="string")S.dist=savedUi.dist;if(typeof savedUi.catSel==="string")S.catSel=savedUi.catSel;if(typeof savedUi.gsex==="string")S.gsex=savedUi.gsex;if(typeof savedUi.gcat==="string")S.gcat=savedUi.gcat;}}catch(ignoreUiPrefs){}
function normalizeStoredRankFilters(){
  var departments=["Maine-et-Loire","Mayenne","Sarthe"],rc=String(S.rankClass||"all");
  if(["all","route","nature"].indexOf(rc)<0){var rp=rc.split("|");if(rp.length!==2||["route","nature"].indexOf(rp[0])<0||departments.indexOf(rp[1])<0)rc="all";}
  S.rankClass=rc;
  S.rankMode=S.rankMode==="cat"?"cat":"all";
  var sx=S.gsex&&S.gsex!=="all"?normalizeSex(S.gsex):"all";
  var ct=S.gcat&&S.gcat!=="all"?normalizeCategory(S.gcat):"all";
  var gp=String(S.group||"all").split("|");
  if(gp.length===1&&gp[0]!=="all"){var oldSex=normalizeSex(gp[0]);S.group=oldSex||"all";sx=oldSex||"all";ct="all";}
  else if(gp.length===2){var groupSex=gp[0]==="*"?"*":normalizeSex(gp[0]),groupCat=normalizeCategory(gp[1]);S.group=groupSex&&groupCat?groupSex+"|"+groupCat:"all";sx=groupSex==="*"?"all":(groupSex||"all");ct=groupCat||"all";}
  else S.group="all";
  if(S.group==="all"&&(sx!=="all"||ct!=="all"))S.group=ct==="all"?sx:(sx==="all"?"*|"+ct:sx+"|"+ct);
  S.gsex=sx;S.gcat=ct;
  if(S.catSel&&!/^[HF]\|(?:CA|JU|ES|SE|M(?:[0-9]|10))$/.test(S.catSel))S.catSel="";
}
normalizeStoredRankFilters();
function reconcileStoredRankFilters(){
  var scope=S.rankClass||"all",ids=new Set();
  S.races.forEach(function(race){if(!inScope(race,scope))return;(Array.isArray(race.results)?race.results:[]).forEach(function(result){if(result&&result.id&&!result.pending)ids.add(String(result.id));});});
  if(!ids.size&&scope!=="all"){S.rankClass="all";scope="all";}
  if(S.group!=="all"){
    var p=S.group.split("|"),hasMatch=S.runners.some(function(r){
      if(!r||!ids.has(String(r.id))||isAnonymousRunnerName(r.name))return false;
      if(p.length===1)return normalizeSex(r.sex)===p[0];
      return (p[0]==="*"||normalizeSex(r.sex)===p[0])&&normalizeCategory(r.cat)===p[1];
    });
    if(!hasMatch){S.group="all";S.gsex="all";S.gcat="all";}
  }
  if(S.rankMode==="cat"&&!S.runners.some(function(r){return normalizeSex(r&&r.sex)&&normalizeCategory(r&&r.cat);})){S.rankMode="all";S.catSel="";}
  savePrefs();
}
function savePrefs(){try{localStorage.setItem(UI_KEY,JSON.stringify({rankClass:S.rankClass||"all",rankMode:S.rankMode||"all",group:S.group||"all",dist:S.dist||"all",catSel:S.catSel||"",gsex:S.gsex||"all",gcat:S.gcat||"all"}));}catch(ignoreUiSave){}}
function save(dataChanged){
  // Le parcours complet des résultats n'est effectué qu'après une vraie modification
  // d'une course ou d'un résultat, jamais lors d'un simple changement d'onglet/filtre.
  if(dataChanged){
    raceListCache=null;raceListCacheRaces=null;raceListCacheRunners=null;raceCitiesLoaded=false;raceCitiesLoading=null;
    var nextFingerprint=S.races.map(function(c){return [c.id,c.date,c.dist,c.type||c.discipline||"",c.department||c.departement||"",(c.results||[]).map(function(a){return (a.id||a.pendingKey||'')+':'+a.time+':'+(a.pendingName||'')}).join(',')].join('~')}).join('|');
    if(nextFingerprint!==eloFingerprint){eloCache={};eloVersion++;eloPending={};eloFingerprint=nextFingerprint;}
  }
  // Supabase est la source de vérité : ne pas stocker les 20 000+ profils dans le navigateur.
  if(remoteReady && S.admin && !TEST_BUILD){
    clearTimeout(saveTimer);
    saveTimer=setTimeout(async function(){
      if(saveInFlight){
        saveTimer=setTimeout(function(){save();},350);
        return;
      }
      saveInFlight=true;
      try{
        var sess=await sb.auth.getSession();
        if(!sess.data.session || sess.data.session.user.id!==ADMIN_AUTH_USER_ID){
          msg.sync="Session administrateur expirée : reconnecte-toi. Aucune sauvegarde n'a été effectuée.";
          render();
          return;
        }
        if(!siteDataRevision)throw new Error("Version de référence absente. Recharge le site avant toute nouvelle sauvegarde.");
        var payload=Object.assign({},siteDataExtra,{runners:S.runners,races:S.races,chronos:S.chronos||[],likes:S.likes||{},liked:S.liked||{},trash:S.trash||[]});
        var res=await sb.rpc("admin_save_site_data",{p_data:payload,p_expected_updated_at:siteDataRevision});
        if(res.error)throw res.error;
        if(!res.data)throw new Error("Supabase n'a pas confirmé la sauvegarde.");
        siteDataRevision=res.data;
        refreshSeoRankCache();
        msg.sync="Sauvegarde confirmée : les modifications sont bien enregistrées sur le serveur.";
        render();
        // Les récompenses ELOCOINS sont traitées après la sauvegarde, sans bloquer l'enregistrement des courses.
        sb.functions.invoke("process-race-elocoins",{body:{}})
          .then(function(rewardResult){
            if(rewardResult.error)console.warn("Traitement ELOCOINS différé :",rewardResult.error);
            else if(!rewardResult.data||!rewardResult.data.ok)console.warn("Traitement ELOCOINS incomplet :",rewardResult.data);
            else console.info("Traitement ELOCOINS terminé :",rewardResult.data.processed,"compte(s).");
          })
          .catch(function(rewardError){console.warn("Traitement ELOCOINS différé :",rewardError);});
      }catch(err){
        console.error("Erreur sauvegarde Supabase",err);
        msg.sync="Échec de sauvegarde Supabase : "+(err&&err.message?err.message:"erreur inconnue")+". Les modifications ne sont pas confirmées sur le serveur.";
        render();
      }finally{
        saveInFlight=false;
      }
    },700);
  }
}
function saveOld(){}
function $(q){return document.querySelector(q)}
function esc(t){return String(t).replace(/[&<>"]/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]})}
function norm(t){return" "+t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" "}
// Libellé court pour les sélections : retire rang/dossard et suffixe de chrono si présents dans le nom brut. Aucune donnée source n'est modifiée.
function runnerDisplayName(r){
 var raw=String(r&&r.name||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
 if(isAnonymousRunnerName(raw))return "Coureur non identifié";
 var name=raw;
 name=name.replace(/^\d+\s+\d+\s+/,"");
 name=name.replace(/\s+[MF]\s+(?:SEM|SEF|ESM|ESF|JUM|JUF|CAM|CAF|MAM|MAF|VEM|VEF|M\d+[MF]?|EAM|EAF|POF|POM)\s+\d{1,2}:\d{2}(?::\d{2})?$/i,"");
 return name.trim()||"Coureur non identifié";
}
function runnerSelectionLabel(r){return [runnerDisplayName(r),String(r&&r.cat||"").trim(),String(normalizeSex(r&&r.sex)||"").trim()].filter(Boolean).join(" · ");}
function duelRunnerSelectionLabel(r){return [runnerSelectionLabel(r),String(r&&(r.club||r.team)||"").trim()].filter(Boolean).join(" · ");}
function isAnonymousRunnerName(value){
  var raw=String(value||"").replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();
  if(!raw)return true;
  var n=norm(raw).trim();
  if(!n)return true;
  // Chronométreurs masquant l'identité : XXX XXX, XXXXX, X X, etc.
  var words=n.split(/\s+/).filter(Boolean);
  if(words.some(function(w){return /^x{3,}$/.test(w)}))return true;
  if(/^(?:anonyme|anonymous|inconnu|inconnue|non renseigne|non communique|masque|masked)$/.test(n))return true;
  if(/^\d+\s+(?:anonyme|anonymous|inconnu|inconnue)$/.test(n))return true;
  // Les chronos ou suites de chiffres importés à la place du nom ne sont pas des identités de coureurs.
  if(/^[0-9\s:.,;\/_-]+$/.test(raw))return true;
  // Certaines anciennes importations ont collé rang, dossard, identité et chrono dans le champ nom.
  if(/^\d+\s+\d+\s+.+\d{1,2}:\d{2}/.test(raw))return true;
  // D'autres lignes ont perdu les colonnes de rang et de nom : il ne reste que sexe, catégorie et chrono.
  if(/^[MF]\s+(?:CA|JU|ES|SE|M\d{1,2})[MF]?(?:\s+.+)?\s+(?:\d{1,2}:)?\d{1,2}:\d{2}$/.test(raw))return true;
  return false;
}
function secs(v){var p=v.split(":").map(Number),t=0;p.forEach(function(x){t=t*60+x});return t}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function uniqueRunnerCount(){var ids=new Set();S.runners.forEach(function(r){if(r&&r.id!==undefined&&r.id!==null&&String(r.id)!=="")ids.add(String(r.id));});return ids.size;}
function classifiedRunnerCount(st){st=st||compute(undefined,"all");var ids=new Set();S.runners.forEach(function(r){var p=r&&st[r.id+"|X"];if(p&&p.n>=MINR)ids.add(String(r.id));});return ids.size;}
function totalResultCount(){return S.races.reduce(function(total,c){return total+(Array.isArray(c.results)?c.results.length:0);},0);}

function workerRacePayload(scope){
  var validRunnerIds={};
  S.runners.forEach(function(r){if(r&&r.id&&!isAnonymousRunnerName(r.name))validRunnerIds[r.id]=true;});
  return S.races.filter(function(c){return inScope(c,scope);}).map(function(c){
    return {id:c.id||"",date:c.date||"",name:c.name||c.nom||c.event||"",nom:c.nom||"",type:c.type||c.discipline||c.category||c.race_type||c.kind||"",discipline:c.discipline||"",category:c.category||"",race_type:c.race_type||"",kind:c.kind||"",department:c.department||c.departement||c.dept||"",city:c.city||c.commune||c.town||c.location||"",dist:c.dist||c.distance||"",distance:c.distance||"",elo_mode:c.elo_mode||"",results:(Array.isArray(c.results)?c.results:[]).filter(function(a){return a&&validRunnerIds[a.id];}).map(function(a){return {id:a.id||null,time:a.time,rk:a.rk,pending:!!a.pending};})};
  });
}
function computeEloWorker(payload){
  var TRAIL=["Trail court","Trail moyen","Trail long"],scope=payload.scope||"all",races=payload.races||[],excludedRaceIds={},excludedRunnerId=String(payload.excludedRunnerId||"");(payload.excludedRaceIds||[]).forEach(function(id){excludedRaceIds[String(id)]=true;});var st={},profile=excludedRunnerId?{elo:1500,n:0,hist:[1500]}:null;
  function raceDisciplineValue(c){var vals=[c&&c.discipline,c&&c.category,c&&c.type,c&&c.race_type,c&&c.kind,c&&c.name,c&&c.nom].filter(Boolean).map(function(v){return String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()}),distance=String(c&&(c.dist||c.distance)||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(),hasTrail=vals.some(function(v){return /trail/.test(v)})||/trail/.test(distance);if(hasTrail){var match=distance.match(/\d+(?:[.,]\d+)?/),km=match?Number(match[0].replace(",",".")):0;if(!km&&/semi/.test(distance))km=21.0975;if(!km&&/marathon/.test(distance))km=42.195;return km>0&&km<21?"nature":"trail"}if(vals.some(function(v){return /nature|cross/.test(v)}))return "nature";if(vals.some(function(v){return /route|road/.test(v)}))return "route";return "route"}
  function inScope(c,s){var disc=raceDisciplineValue(c);if(disc==="trail")return false;if(!s||s==="all")return true;var parts=String(s).split("|");if(parts[0]!=="all"&&disc!==parts[0])return false;var dep=String(c&&(c.department||c.departement||c.dept)||"").trim();if(!dep){var place=String(c&&(c.city||c.commune||c.town||c.location)||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();if(place==="doue la fontaine"||place==="doue-en-anjou")dep="49";}dep=dep==="44"?"Loire-Atlantique":dep==="49"?"Maine-et-Loire":dep==="53"?"Mayenne":dep==="72"?"Sarthe":dep==="85"?"Vendée":dep||"Non renseigné";return parts.length<2||dep===parts[1]}
  function timeSec(v){if(typeof v==="number"&&isFinite(v))return v;var raw=String(v||"").trim();if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);if(raw.indexOf(":")>=0){var p=raw.split(":").map(Number);if(p.every(isFinite)){var n=0;p.forEach(function(x){n=n*60+x});return n}}return 0}
  function g(id,d){var k=id+"|"+d;return st[k]||(st[k]={elo:1500,n:0,hist:[1500]})}
  races.slice().sort(function(a,b){return String(a.date||"").localeCompare(String(b.date||""));}).filter(function(c){return inScope(c,scope)}).forEach(function(c){
    var raceExcluded=!!excludedRaceIds[String(c.id||"")];
    var r=(c.results||[]).filter(function(a){return !a.pending&&!!a.id}),m=r.length;if(m<2)return;
    var rankMode=c.elo_mode==="rank";
    var players=new Array(m),times=new Array(m),dl=new Array(m);
    for(var i=0;i<m;i++){players[i]=g(r[i].id,"X");times[i]=rankMode?(Number(r[i].rk)||0):timeSec(r[i].time);dl[i]=0;}
    for(var i=0;i<m;i++)for(var j=i+1;j<m;j++){
      var pa=players[i],pb=players[j],ea=1/(1+Math.pow(10,(pb.elo-pa.elo)/400));
      var ta=times[i],tb=times[j],sa=ta<tb?1:ta>tb?0:.5,mult=1;
      if(!rankMode&&ta>0&&tb>0){var gap=Math.abs(ta-tb)/Math.min(ta,tb);mult=Math.min(1.5,1+0.5*Math.log(1+gap/0.01));}
      var k=(pa.n<5||pb.n<5)?40:24;
      dl[i]+=k/(m-1)*mult*(sa-ea);
      dl[j]+=k/(m-1)*mult*((1-sa)-(1-ea));
    }
    if(profile){
      var profileIndex=-1;
      for(var pi=0;pi<m;pi++){if(String(r[pi].id)===excludedRunnerId){profileIndex=pi;break;}}
      if(profileIndex>=0&&!raceExcluded){
        var profileDelta=0,profileTime=times[profileIndex];
        for(var pj=0;pj<m;pj++){
          if(pj===profileIndex)continue;
          var opponent=players[pj],expected=1/(1+Math.pow(10,(opponent.elo-profile.elo)/400));
          var opponentTime=times[pj],score=profileTime<opponentTime?1:profileTime>opponentTime?0:.5,multiplier=1;
          if(!rankMode&&profileTime>0&&opponentTime>0){var profileGap=Math.abs(profileTime-opponentTime)/Math.min(profileTime,opponentTime);multiplier=Math.min(1.5,1+0.5*Math.log(1+profileGap/0.01));}
          var profileK=(profile.n<5||opponent.n<5)?40:24;
          profileDelta+=profileK/(m-1)*multiplier*(score-expected);
        }
        profile.elo+=profileDelta;profile.n++;profile.hist.push(profile.elo);
      }
    }
    for(var i=0;i<m;i++){players[i].elo+=dl[i];players[i].n++;players[i].hist.push(players[i].elo);}
  });
  if(profile)st[excludedRunnerId+"|X"]=profile;
  return st;
}
function requestEloCompute(scope,profileRunnerId){
  var scopeKey=String(scope||"all"),key=profileRunnerId?"profile:"+String(profileRunnerId)+":"+scopeKey:scopeKey;
  if(eloCache[key])return true;
  if(eloPending[key]===eloVersion)return true;
  if(eloWorkerFailed||!window.Worker||!window.Blob||!window.URL||!URL.createObjectURL)return false;
  try{
    if(!eloWorker){
      var source="self.onmessage=function(e){try{var data=("+computeEloWorker.toString()+")(e.data);self.postMessage({key:e.data.key,version:e.data.version,data:data});}catch(err){self.postMessage({key:e.data.key,version:e.data.version,error:String(err&&err.message||err)});}};";
      eloWorkerUrl=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
      eloWorker=new Worker(eloWorkerUrl);
      eloWorker.onmessage=function(event){
        var result=event.data||{};
        if(result.version!==eloVersion)return;
        delete eloPending[result.key];
        if(result.error){eloWorkerFailed=true;try{eloWorker.terminate();}catch(ignoreTerminate){}eloWorker=null;render();return;}
        eloCache[result.key]=result.data||{};
        if(result.key==="all"){ALL=eloCache[result.key];sendGhostRaceTitles();}
        render();
      };
      eloWorker.onerror=function(){
        eloWorkerFailed=true;eloPending={};
        try{eloWorker.terminate();}catch(ignoreTerminate){}
        eloWorker=null;render();
      };
    }
    eloPending[key]=eloVersion;
    var payload={key:key,version:eloVersion,scope:scopeKey,races:workerRacePayload(scopeKey)};if(profileRunnerId){payload.excludedRunnerId=String(profileRunnerId);payload.excludedRaceIds=profileResultExclusions.filter(function(x){return String(x.runner_id)===String(profileRunnerId);}).map(function(x){return String(x.race_id);});}eloWorker.postMessage(payload);
    return true;
  }catch(error){
    eloWorkerFailed=true;eloPending={};
    try{if(eloWorker)eloWorker.terminate();}catch(ignoreTerminate2){}
    eloWorker=null;
    return false;
  }
}
function computeProfile(runnerId,scope){
  // Une exclusion n’est active que si le résultat est encore présent sur cette fiche.
  // Si le résultat a été transféré à un homonyme, ne pas lancer un second calcul ELO complet.
  var excluded=profileResultExclusions.filter(function(x){
    if(String(x.runner_id)!==String(runnerId))return false;
    var race=S.races.filter(function(c){return String(c.id)===String(x.race_id);})[0];
    return !!(race&&Array.isArray(race.results)&&race.results.some(function(a){return String(a.id)===String(runnerId);}));
  }).map(function(x){return String(x.race_id);});
  if(!excluded.length)return compute(undefined,scope);
  var key="profile:"+String(runnerId)+":"+String(scope||"all");
  if(eloCache[key])return eloCache[key];
  if(requestEloCompute(scope,runnerId))return {};
  return compute(undefined,scope,null,excluded,runnerId);
}
function compute(pred,scope,unused,excludedRaceIds,excludedRunnerId){
  var cacheable=!pred&&!excludedRaceIds,cacheKey=""+(scope||"all");
  if(cacheable&&eloCache[cacheKey])return eloCache[cacheKey];
  if(cacheable&&requestEloCompute(cacheKey))return {};
  pred=pred||function(){return true};var excludedMap={};(excludedRaceIds||[]).forEach(function(raceId){excludedMap[String(raceId)]=true;});function kd(c){return scope?"X":c.dist}
  var validRunnerIds={};S.runners.forEach(function(r){if(r&&r.id&&!isAnonymousRunnerName(r.name))validRunnerIds[r.id]=true;});
  var st={},profile=excludedRunnerId?{elo:1500,n:0,hist:[1500]}:null;
  function timeSec(v){if(typeof v==="number"&&isFinite(v))return v;var raw=String(v||"").trim();if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);if(raw.indexOf(":")>=0){var p=raw.split(":").map(Number);if(p.every(isFinite)){var n=0;p.forEach(function(x){n=n*60+x});return n}}return 0}
  function g(id,d){var k=id+"|"+d;return st[k]||(st[k]={elo:1500,n:0,hist:[1500]})}
  S.races.slice().sort(function(a,b){return String(a.date||"").localeCompare(String(b.date||""));}).filter(function(c){return inScope(c,scope)}).forEach(function(c){
    var raceExcluded=!!excludedMap[String(c.id||"")];
    var r=c.results.filter(function(a){return !a.pending&&!!a.id&&validRunnerIds[a.id]&&pred(a.id)}),m=r.length;if(m<2)return;
    var rankMode=c.elo_mode==="rank";
    var players=new Array(m),times=new Array(m),dl=new Array(m);
    for(var i=0;i<m;i++){players[i]=g(r[i].id,kd(c));times[i]=rankMode?(Number(r[i].rk)||0):timeSec(r[i].time);dl[i]=0;}
    for(var i=0;i<m;i++)for(var j=i+1;j<m;j++){
      var pa=players[i],pb=players[j],ea=1/(1+Math.pow(10,(pb.elo-pa.elo)/400));
      var ta=times[i],tb=times[j],sa=ta<tb?1:ta>tb?0:.5,mult=1;
      if(!rankMode&&ta>0&&tb>0){var gap=Math.abs(ta-tb)/Math.min(ta,tb);mult=Math.min(1.5,1+0.5*Math.log(1+gap/0.01));}
      var k=(pa.n<5||pb.n<5)?40:24;
      dl[i]+=k/(m-1)*mult*(sa-ea);
      dl[j]+=k/(m-1)*mult*((1-sa)-(1-ea));
    }
    if(profile){
      var profileIndex=-1;
      for(var pi=0;pi<m;pi++){if(String(r[pi].id)===String(excludedRunnerId)){profileIndex=pi;break;}}
      if(profileIndex>=0&&!raceExcluded){
        var profileDelta=0,profileTime=times[profileIndex];
        for(var pj=0;pj<m;pj++){
          if(pj===profileIndex)continue;
          var opponent=players[pj],expected=1/(1+Math.pow(10,(opponent.elo-profile.elo)/400));
          var opponentTime=times[pj],score=profileTime<opponentTime?1:profileTime>opponentTime?0:.5,multiplier=1;
          if(!rankMode&&profileTime>0&&opponentTime>0){var profileGap=Math.abs(profileTime-opponentTime)/Math.min(profileTime,opponentTime);multiplier=Math.min(1.5,1+0.5*Math.log(1+profileGap/0.01));}
          var profileK=(profile.n<5||opponent.n<5)?40:24;
          profileDelta+=profileK/(m-1)*multiplier*(score-expected);
        }
        profile.elo+=profileDelta;profile.n++;profile.hist.push(profile.elo);
      }
    }
    for(var i=0;i<m;i++){players[i].elo+=dl[i];players[i].n++;players[i].hist.push(players[i].elo);}
  });
  if(profile)st[String(excludedRunnerId)+"|"+(scope?"X":(S.races.length?((S.races[0]&&S.races[0].dist)||"undefined"):"undefined"))]=profile;
  if(cacheable)eloCache[cacheKey]=st;
  return st;
}
function board(st,d){
  if(boardCacheState!==st||boardCacheRunners!==S.runners){boardCacheState=st;boardCacheRunners=S.runners;boardCacheValue={};}
  var key=String(d||"all");if(boardCacheValue[key])return boardCacheValue[key];
  var rows=S.runners.map(function(r){var p=st[r.id+"|"+d];return p&&p.n&&!isAnonymousRunnerName(r.name)?{r:r,p:p}:null}).filter(Boolean);
  rows.sort(function(a,b){return b.p.elo-a.p.elo});
  boardCacheValue[key]={ranked:rows.filter(function(x){return x.p.n>=MINR}),prov:rows.filter(function(x){return x.p.n<MINR})};
  return boardCacheValue[key];
}
function normalizeSex(value){
  var v=String(value||"").trim().toUpperCase();
  if(["H","M","HOMME","HOMMES","MASCULIN","MALE"].indexOf(v)>=0)return "H";
  if(["F","FEMME","FEMMES","FEMININ","FÉMININ","FEMALE"].indexOf(v)>=0)return "F";
  return "";
}
function normalizeCategory(value){
  var v=String(value||"").trim().toUpperCase().replace(/\s+/g,"");
  return CATS.indexOf(v)>=0?v:"";
}
function sexRankInfo(st,runnerId){
  var runner=S.runners.filter(function(r){return r.id===runnerId})[0],sex=runner&&normalizeSex(runner.sex);
  if(!sex)return null;
  var rows=S.runners.map(function(r){var p=st[r.id+"|X"];return !isAnonymousRunnerName(r.name)&&normalizeSex(r.sex)===sex&&p&&p.n>=MINR?{r:r,p:p}:null}).filter(Boolean);
  rows.sort(function(a,b){return b.p.elo-a.p.elo});
  var index=rows.findIndex(function(x){return x.r.id===runnerId});
  return {sex:sex,rank:index>=0?index+1:0,total:rows.length};
}
function categoryRankInfo(st,runnerId){
  var runner=S.runners.filter(function(r){return r.id===runnerId})[0];
  var category=runner&&normalizeCategory(runner.cat),sex=runner&&normalizeSex(runner.sex);
  // Une valeur comme « M » est un sexe éventuel, jamais une catégorie d'âge.
  if(!category||!sex)return null;
  var rows=S.runners.map(function(r){var p=st[r.id+"|X"];return !isAnonymousRunnerName(r.name)&&normalizeCategory(r.cat)===category&&normalizeSex(r.sex)===sex&&p&&p.n>=MINR?{r:r,p:p}:null}).filter(Boolean);
  rows.sort(function(a,b){return b.p.elo-a.p.elo});
  var index=rows.findIndex(function(x){return x.r.id===runnerId});
  return {category:category,sex:sex,rank:index>=0?index+1:0,total:rows.length};
}
function profileRankIndex(st){
  if(profileRankCacheState===st&&profileRankCacheRunners===S.runners&&profileRankCacheValue)return profileRankCacheValue;
  var rows=board(st,"X").ranked,global={},sexRanks={},sexTotals={},categoryRanks={},categoryTotals={};
  rows.forEach(function(x,i){
    var id=x.r.id,sex=normalizeSex(x.r.sex),cat=normalizeCategory(x.r.cat);
    global[id]=i+1;
    if(sex){sexTotals[sex]=(sexTotals[sex]||0)+1;sexRanks[id]=sexTotals[sex];}
    if(sex&&cat){var key=sex+"|"+cat;categoryTotals[key]=(categoryTotals[key]||0)+1;categoryRanks[id]=categoryTotals[key];}
  });
  profileRankCacheState=st;profileRankCacheRunners=S.runners;
  profileRankCacheValue={global:global,total:rows.length,sexRanks:sexRanks,sexTotals:sexTotals,categoryRanks:categoryRanks,categoryTotals:categoryTotals};
  return profileRankCacheValue;
}
function formatElo(v){var n=Number(v);return Number.isFinite(n)?n.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';}
function parseBirthDate(value){var m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value||''));if(!m)return null;var y=Number(m[1]),mo=Number(m[2]),d=Number(m[3]),dt=new Date(y,mo-1,d,12,0,0,0);if(dt.getFullYear()!==y||dt.getMonth()!==mo-1||dt.getDate()!==d)return null;var now=new Date();var today=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);if(dt>today)return null;var age=now.getFullYear()-y;if(now.getMonth()<mo-1||(now.getMonth()===mo-1&&now.getDate()<d))age--;return {date:value,age:age};}
function delta(p){var d=Math.round(p.hist[p.hist.length-1]-p.hist[p.hist.length-2]);return d?'<span class="dl '+(d>0?'up':'down')+'">'+(d>0?'+':'−')+Math.abs(d)+'</span>':''}
function groupPred(g){
  if(!g||g==="all")return function(){return true};
  var p=g.split("|"),map={};S.runners.forEach(function(r){map[r.id]=r});
  return function(id){var r=map[id];if(!r)return false;return p.length===1?normalizeSex(r.sex)===p[0]:((p[0]==="*"||normalizeSex(r.sex)===p[0])&&normalizeCategory(r.cat)===p[1])}
}
function groupSelect(){
  var cats={};S.runners.forEach(function(r){var c=normalizeCategory(r.cat);if(c)cats[c]=1});
  var list=Object.keys(cats).sort(function(a,b){return CATS.indexOf(a)-CATS.indexOf(b)}),sx=S.gsex||"all",ct=S.gcat||"all";
  function ch(act,v,l,on){return '<button class="chip'+(on?' on':'')+'" data-act="'+act+'" data-v="'+v+'">'+l+'</button>'}
  return '<p class="meta" style="margin:4px 0">Comparer avec</p><div class="chips">'+ch("gsex","all","Tous",sx==="all")+ch("gsex","H","Hommes",sx==="H")+ch("gsex","F","Femmes",sx==="F")+'</div><div class="chips">'+ch("gcat","all","Toutes catégories",ct==="all")+list.map(function(c){return ch("gcat",c,c,ct===c)}).join("")+'</div><p class="meta" style="margin:-2px 0 8px">Le classement sélectionné détermine la discipline et le département pris en compte.</p><label for="srch">Rechercher un coureur</label><input id="srch" placeholder="Nom ou prénom" value="'+esc(S.q||"")+'" enterkeyhint="search">';
}
function groupSelectOld(){
  var seen={},opts=[["all","Tous les coureurs"],["H","Hommes"],["F","Femmes"]];
  S.runners.forEach(function(r){if(r.sex&&r.cat){var k=r.sex+"|"+r.cat;seen[k]=[r.sex,r.cat,(seen[k]?seen[k][2]:0)+1]}});
  Object.keys(seen).sort(function(a,b){var x=seen[a],y=seen[b];return CATS.indexOf(x[1])-CATS.indexOf(y[1])||(x[0]<y[0]?-1:1)}).forEach(function(k){opts.push([k,seen[k][1]+(seen[k][0]==="F"?" femmes":" hommes")+" ("+seen[k][2]+")"])});
  return '<label for="srch">Rechercher un coureur</label><input id="srch" placeholder="Nom ou prénom" value="'+esc(S.q||"")+'" enterkeyhint="search"><label for="grp">Afficher seulement</label><select id="grp">'+opts.map(function(o){return '<option value="'+o[0]+'"'+(o[0]===S.group?' selected':'')+'>'+o[1]+'</option>'}).join("")+'</select><p class="meta" style="margin:-2px 0 8px">Le classement sélectionné détermine la discipline et le département pris en compte.</p>';
}
function raceDisciplineValue(c){var vals=[c&&c.discipline,c&&c.category,c&&c.type,c&&c.race_type,c&&c.kind,c&&c.name,c&&c.nom].filter(Boolean).map(function(v){return String(v).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim()}),distance=String(c&&(c.dist||c.distance)||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim(),hasTrail=vals.some(function(v){return /trail/.test(v)})||/trail/.test(distance);if(hasTrail){var match=distance.match(/\d+(?:[.,]\d+)?/),km=match?Number(match[0].replace(",",".")):0;if(!km&&/semi/.test(distance))km=21.0975;if(!km&&/marathon/.test(distance))km=42.195;return km>0&&km<21?"nature":"trail"}if(vals.some(function(v){return /nature|cross/.test(v)}))return "nature";if(vals.some(function(v){return /route|road/.test(v)}))return "route";return "route"}
function inScope(c,s){var disc=raceDisciplineValue(c);if(disc==="trail")return false;if(!s||s==="all")return true;var parts=String(s).split("|");if(parts[0]!=="all"&&disc!==parts[0])return false;var dep=String(c&&(c.department||c.departement||c.dept)||"").trim();if(!dep){var place=String(c&&(c.city||c.commune||c.town||c.location)||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();if(place==="doue la fontaine"||place==="doue-en-anjou")dep="49";}dep=dep==="44"?"Loire-Atlantique":dep==="49"?"Maine-et-Loire":dep==="53"?"Mayenne":dep==="72"?"Sarthe":dep==="85"?"Vendée":dep||"Non renseigné";return parts.length<2||dep===parts[1]}
function typeChips(){
  var d=S.rankClass||"all";
  var choices=[["all","Général Route + Nature"],["route","Général Route"],["nature","Général Nature"],["route|Maine-et-Loire","Route · Maine-et-Loire"],["nature|Maine-et-Loire","Nature · Maine-et-Loire"],["route|Mayenne","Route · Mayenne"],["nature|Mayenne","Nature · Mayenne"],["route|Sarthe","Route · Sarthe"],["nature|Sarthe","Nature · Sarthe"]];
  return '<p class="meta" style="margin:4px 0">Choisir l’un des 9 classements</p><div class="chips">'+choices.map(function(x){return '<button class="chip'+(d===x[0]?' on':'')+'" data-act="rankclass" data-v="'+esc(x[0])+'">'+esc(x[1])+'</button>'}).join('')+'</div>';
}
function qOK(name){if(!S.q)return true;var n=norm(name),ws=norm(S.q).trim().split(" ");return ws.every(function(w){return n.indexOf(w)>=0})}
function rowHTML(x,rk){
  var cat=normalizeCategory(x.r.cat),sex=normalizeSex(x.r.sex),meta=(sex?(sex==="F"?"Femme":"Homme"):"Sexe non renseigné")+(cat?" · "+cat:" · catégorie d'âge non renseignée");
  var personalState=(linkedRunner===x.r.id||S.me===x.r.id)?computeProfile(x.r.id,"all"):null;
  var displayP=personalState&&personalState[x.r.id+"|X"]?personalState[x.r.id+"|X"]:x.p;
  return '<button class="row'+(x.r.id===S.me?' me':'')+'" style="width:100%;text-align:left;cursor:pointer" data-act="publicprofile" data-v="'+esc(x.r.id)+'" aria-label="Voir le profil de '+esc(x.r.name)+'"><span class="num rk'+(rk>0&&rk<4?' medal m'+rk:'')+'">'+(rk||"–")+'</span><div><div class="nm">'+esc(x.r.name)+(x.r.id===S.me?' (toi)':'')+'</div><div class="meta">'+esc(meta)+' · '+(rk?displayP.n+' course'+(displayP.n>1?'s':''):'En cours de classement, '+displayP.n+' course'+(displayP.n>1?'s':'')+' sur '+MINR)+' · '+((S.likes[x.r.id]||0))+' ❤️</div></div><div><div class="num elo">'+formatElo(displayP.elo)+'</div>'+delta(displayP)+'</div></button>';
}
function eloChart(hist,dates){
  var W=900,H=300,L=86,R=24,T=20,B=50,n=hist.length;
  if(n<2)return '<p class="empty">Le graphique apparaîtra après la première course.</p>';
  var mn=Math.min.apply(null,hist),mx=Math.max.apply(null,hist),pad=Math.max(8,(mx-mn)*.15);mn-=pad;mx+=pad;
  function X(i){return L+(W-L-R)*i/(n-1)}function Y(v){return T+(H-T-B)*(1-(v-mn)/(mx-mn))}
  var g='',i,v;
  for(i=0;i<=3;i++){v=mn+(mx-mn)*i/3;g+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v).toFixed(1)+'" y2="'+Y(v).toFixed(1)+'" stroke="#2A4055" stroke-width="1"/><text x="'+(L-12)+'" y="'+(Y(v)+8).toFixed(1)+'" text-anchor="end" fill="#9EB0C1" font-size="22">'+Math.round(v)+'</text>'}
  var pts=hist.map(function(e,k){return X(k).toFixed(1)+','+Y(e).toFixed(1)}).join(' ');
  var dots=hist.map(function(e,k){var label=(dates[k]||("Course "+k))+" · "+formatElo(e)+" points ELO";return '<circle cx="'+X(k).toFixed(1)+'" cy="'+Y(e).toFixed(1)+'" r="8" fill="#278A50" stroke="#0B1724" stroke-width="3"><title>'+esc(label)+'</title></circle>'}).join('');
  return '<div class="pf-chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Évolution de l’ELO après chaque course">'+g+'<polyline points="'+pts+'" fill="none" stroke="#278A50" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'+dots+'<text x="'+L+'" y="'+(H-12)+'" fill="#9EB0C1" font-size="22">'+esc(dates[0]||'')+'</text><text x="'+(W-R)+'" y="'+(H-12)+'" text-anchor="end" fill="#9EB0C1" font-size="22">'+esc(dates[n-1]||'')+'</text></svg><div class="meta" style="padding:0 6px 6px">Départ à 1500, puis le niveau après chaque course. Une course = un point.</div></div>';
}

function eloDualChart(routeState,natureState,runnerId){
  var rp=routeState&&routeState[runnerId+"|X"],np=natureState&&natureState[runnerId+"|X"],rh=rp&&rp.hist?rp.hist:[1500],nh=np&&np.hist?np.hist:[1500];
  var W=900,H=310,L=82,R=24,T=24,B=48,all=rh.concat(nh),mn=Math.min.apply(null,all),mx=Math.max.apply(null,all),pad=Math.max(8,(mx-mn)*.15);mn-=pad;mx+=pad;
  function X(i,n){return L+(W-L-R)*(n<=1?0:i/(n-1))}function Y(v){return T+(H-T-B)*(1-(v-mn)/(mx-mn))}
  var g='';for(var i=0;i<=3;i++){var v=mn+(mx-mn)*i/3;g+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="#2A4055"/><text x="'+(L-12)+'" y="'+(Y(v)+7)+'" text-anchor="end" fill="#9EB0C1" font-size="20">'+Math.round(v)+'</text>'}
  function line(hist,color,label){if(!hist||hist.length<2)return '';var pts=hist.map(function(e,k){return X(k,hist.length).toFixed(1)+','+Y(e).toFixed(1)}).join(' ');var dots=hist.map(function(e,k){return '<circle cx="'+X(k,hist.length)+'" cy="'+Y(e)+'" r="5" fill="'+color+'"><title>'+label+' · '+formatElo(e)+'</title></circle>'}).join('');return '<polyline points="'+pts+'" fill="none" stroke="'+color+'" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'+dots}
  return '<div class="pf-chart"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Évolution ELO Route et Courses nature">'+g+line(rh,'#3B82F6','Route')+line(nh,'#22C55E','Courses nature')+'</svg><div style="display:flex;gap:18px;flex-wrap:wrap;padding:4px 8px"><span><b style="color:#3B82F6">●</b> Route · '+(rp?formatElo(rp.elo):'Pas encore de résultat')+'</span><span><b style="color:#22C55E">●</b> Courses nature · '+(np?formatElo(np.elo):'Pas encore de résultat')+'</span></div><div class="meta" style="padding:0 6px 6px">Deux ELO indépendants, sur la même échelle, avec un départ à 1500 points.</div></div>';
}

function runnerInitials(name){
  var parts=String(name||'').trim().split(/\s+/).filter(Boolean);
  if(!parts.length)return '?';
  return (parts.length===1?parts[0].slice(0,2):parts[0].charAt(0)+parts[parts.length-1].charAt(0)).toLocaleUpperCase('fr-FR');
}
function fightAvatarHTML(runnerId,name,blue){
  var photo=avatarMap[runnerId],cls='fight-portrait'+(blue?' fight-portrait-blue':'');
  if(photo&&/^https:\/\//i.test(photo))return '<img class="'+cls+'" data-fight-avatar-for="'+esc(runnerId)+'" src="'+esc(photo)+'" alt="Photo de '+esc(name)+'">';
  return '<div class="'+cls+' fight-initials" data-fight-avatar-for="'+esc(runnerId)+'" aria-label="'+esc(name)+'">'+esc(runnerInitials(name))+'</div>';
}
function fightDistanceKm(course){
  var d=String(course.dist||'').toLowerCase().replace(',','.');
  if(d.indexOf('semi')>=0)return 21.0975;if(d.indexOf('marathon')>=0)return 42.195;
  var m=d.match(/(\d+(?:\.\d+)?)/);return m?Number(m[1]):0;
}
function fightTimeSeconds(value){
  if(typeof value==='number'&&Number.isFinite(value))return value;
  var raw=String(value||'').trim();if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);
  if(raw.indexOf(':')>=0){var parts=raw.split(':').map(Number);if(parts.every(Number.isFinite)){var n=0;parts.forEach(function(x){n=n*60+x});return n;}}
  return 0;
}
function fightRunnerMetrics(runnerId,st){
  if(fightMetricCacheState!==st){fightMetricCacheState=st;fightMetricCache={};}
  if(fightMetricCache[runnerId])return fightMetricCache[runnerId];
  var races=S.races.filter(function(c){return (c.results||[]).some(function(x){return x.id===runnerId&&!x.pending;});});
  var speeds=[],forces=[];
  races.forEach(function(c){var result=(c.results||[]).filter(function(x){return x.id===runnerId&&!x.pending;})[0];if(!result)return;
    var km=fightDistanceKm(c),sec=fightTimeSeconds(result.time);
    if(km>0&&sec>0)speeds.push(km/(sec/3600));
    var rows=(c.results||[]).filter(function(x){return !x.pending&&x.id;}),pos=Number(result.rk);
    if(!(pos>0)){var targetTime=fightTimeSeconds(result.time),ownIndex=rows.findIndex(function(x){return x.id===runnerId;}),ahead=0;rows.forEach(function(x,i){var t=fightTimeSeconds(x.time);if(t<targetTime||(t===targetTime&&i<ownIndex))ahead++;});pos=ahead+1;}
    if(rows.length>1&&pos>0)forces.push(100*(1-(pos-1)/(rows.length-1)));
  });
  var avg=function(a){return a.length?a.reduce(function(x,y){return x+y;},0)/a.length:null;};
  var speed=avg(speeds),force=avg(forces),mean=force===null?null:force;
  var variance=mean===null?null:forces.reduce(function(sum,x){return sum+Math.pow(x-mean,2);},0)/Math.max(1,forces.length);
  var regularity=variance===null?null:Math.max(0,100-Math.sqrt(variance)*1.5);
  var p=st[runnerId+'|X'],elo=p&&p.n?p.elo:1500;
  fightMetricCache[runnerId]={races:races.length,speed:speed,force:force,regularity:regularity,elo:elo};
  return fightMetricCache[runnerId];
}
function fightPairScores(a,b,key){
  var av=a[key],bv=b[key];if(av===null||bv===null||!Number.isFinite(Number(av))||!Number.isFinite(Number(bv)))return [null,null];
  if(key==='elo'){var left=100/(1+Math.pow(10,(Number(bv)-Number(av))/400));return [left,100-left];}
  var sum=Number(av)+Number(bv);if(sum<=0)return [50,50];return [100*Number(av)/sum,100*Number(bv)/sum];
}

function fightScorePanelHTML(id,opponentId,nameA,nameB,st,rankA,rankB){
  var aMetrics=fightRunnerMetrics(id,st),bMetrics=fightRunnerMetrics(opponentId,st);
  var eloA=formatElo(aMetrics.elo),eloB=formatElo(bMetrics.elo);
  var criteria=[{key:'elo',label:'ELO',weight:30},{key:'force',label:'FORCE',weight:25},{key:'speed',label:'VITESSE',weight:20},{key:'regularity',label:'RÉGULARITÉ',weight:15},{key:'races',label:'EXPÉRIENCE',weight:10}];
  var rows='',weightedA=0,weightTotal=0;
  criteria.forEach(function(c){
    var pair;
    if(c.key==='races'){var ea=Math.sqrt(Math.max(0,aMetrics.races)),eb=Math.sqrt(Math.max(0,bMetrics.races)),sum=ea+eb;pair=sum>0?[100*ea/sum,100*eb/sum]:[50,50];}
    else pair=fightPairScores(aMetrics,bMetrics,c.key);
    var a=pair[0],b=pair[1],valid=a!==null&&b!==null;
    if(valid){weightedA+=c.weight*a/100;weightTotal+=c.weight;}
    var av=c.key==='speed'?(aMetrics.speed===null?'—':aMetrics.speed.toFixed(1)+' km/h'):c.key==='force'||c.key==='regularity'?(aMetrics[c.key]===null?'—':Math.round(aMetrics[c.key])+'/100'):c.key==='elo'?eloA:aMetrics.races;
    var bv=c.key==='speed'?(bMetrics.speed===null?'—':bMetrics.speed.toFixed(1)+' km/h'):c.key==='force'||c.key==='regularity'?(bMetrics[c.key]===null?'—':Math.round(bMetrics[c.key])+'/100'):c.key==='elo'?eloB:bMetrics.races;
    var leftWidth=valid?Math.max(0,Math.min(100,a)):0,rightWidth=valid?Math.max(0,Math.min(100,b)):0;
    var leftClass=!valid?'neutral':a>b?'green':a<b?'red':'neutral',rightClass=!valid?'neutral':b>a?'green':b<a?'red':'neutral';
    rows+='<div class="fight-stat"><div class="fight-stat-value '+leftClass+'">'+(valid?Math.round(a):'—')+'</div><div class="fight-bar left"><div class="fight-fill '+(valid?leftClass:'blue')+'" style="width:'+leftWidth+'%"></div></div><div class="fight-stat-label">'+c.label+' <span style="opacity:.7">('+c.weight+'%)</span></div><div class="fight-bar"><div class="fight-fill '+(valid?rightClass:'blue')+'" style="width:'+rightWidth+'%"></div></div><div class="fight-stat-value '+rightClass+'">'+(valid?Math.round(b):'—')+'</div><div class="fight-note" style="grid-column:1/-1;margin:0">'+esc(String(av))+' <span style="opacity:.65">VS</span> '+esc(String(bv))+'</div></div>';
  });
  var scoreA=weightTotal?100*weightedA/weightTotal:50,scoreB=100-scoreA;
  var scoreAText=scoreA.toFixed(1).replace('.',','),scoreBText=scoreB.toFixed(1).replace('.',',');
  var winner=scoreA>scoreB?nameA:scoreB>scoreA?nameB:'ÉGALITÉ';
  return '<div class="fight-arena"><div class="fight-top"><div class="fight-fighter">'+fightAvatarHTML(id,nameA,false)+'<div class="fight-fighter-info"><div class="fight-fighter-name">'+esc(nameA)+'</div><div class="fight-fighter-meta">ELO '+eloA+' · Rang '+rankA+'</div></div></div><div class="fight-vs">VS</div><div class="fight-fighter blue">'+fightAvatarHTML(opponentId,nameB,true)+'<div class="fight-fighter-info"><div class="fight-fighter-name">'+esc(nameB)+'</div><div class="fight-fighter-meta">ELO '+eloB+' · Rang '+rankB+'</div></div></div></div><div class="fight-score-title">JAUGES DU COMBAT</div><div class="fight-stats">'+rows+'</div><div class="fight-total"><div class="fight-total-side '+(scoreA>scoreB?'winner':scoreA<scoreB?'loser':'')+'"><span>'+esc(nameA)+'</span><strong>'+scoreAText+' / 100</strong></div><div class="fight-total-label">TOTAL FINAL</div><div class="fight-total-side '+(scoreB>scoreA?'winner':scoreB<scoreA?'loser':'')+'"><span>'+esc(nameB)+'</span><strong>'+scoreBText+' / 100</strong></div></div><div class="fight-result">'+(winner==='ÉGALITÉ'?'FAVORIS À ÉGALITÉ':'FAVORI STATISTIQUE : '+esc(winner))+'</div><p class="fight-note">Score indicatif avant course : ELO 30 %, Force 25 %, Vitesse 20 %, Régularité 15 %, Expérience 10 %. Les données manquantes sont exclues puis les pondérations restantes ajustées. Les deux scores totalisent toujours 100 points. Le vainqueur réel d’un duel officiel dépendra du résultat publié de la course.</p></div>';
}

function runnerProfile(id,isMine){
  // Si le profil consulté est celui du compte connecté, conserver les commandes de modification même depuis le classement public.
  isMine=!!(isMine||(linkedRunner&&linkedRunner===id)||(S.me&&S.me===id));
  var r=S.runners.filter(function(x){return x.id===id})[0];
  if(!r)return '<h2>Profil coureur</h2><p class="empty">Ce profil est introuvable.</p><button class="ghost" data-act="backrank">Retour au classement</button>';
  var allState=compute(undefined,"all"),routeState=compute(undefined,"route"),natureState=compute(undefined,"nature");
  // Courbe et ELO du profil : recalcul personnel sans les résultats écartés.
  // Les classements publics conservent tous les résultats.
  var personalAllState=computeProfile(id,"all"),personalRouteState=computeProfile(id,"route"),personalNatureState=computeProfile(id,"nature");
  // Adversaire mémorisé pour le duel comparatif du profil ; aucune sélection ne doit bloquer le rendu.
  var duelOpponentId=S.profileDuelOpponentByRunner&&S.profileDuelOpponentByRunner[id];
  var duelOpponent=duelOpponentId?S.runners.filter(function(x){return x.id===duelOpponentId;})[0]||null:null;
  function duelRunnerLabel(x){return duelRunnerSelectionLabel(x);}
  var compareOptions=S.runners.filter(function(x){return x.id!==id&&!isAnonymousRunnerName(x.name);}).slice().sort(function(a,b){return String(a.name||"").localeCompare(String(b.name||""),"fr");}).map(function(x){return '<option value="'+escapeAttr(duelRunnerLabel(x))+'"></option>';}).join("");
  var p=personalAllState[id+"|X"];
  // Un seul tri construit les rangs général, sexe et catégorie ; le résultat est réutilisé entre profils.
  var rankIndex=profileRankIndex(personalAllState),idx=(rankIndex.global[id]||0)-1,allRankedCount=rankIndex.total;
  var mine=S.races.filter(function(c){return !isProfileResultExcluded(id,c.id)&&c.results.some(function(a){return a.id===id})});
  var excludedMine=S.races.filter(function(c){return isProfileResultExcluded(id,c.id)&&c.results.some(function(a){return a.id===id})});
  var total=mine.length,liked=!!S.liked[id],eloMax=p&&p.n?Math.max.apply(null,p.hist):0,since=p&&p.n?p.elo-1500:0;
  function place(c){var a=null,ownIndex=-1;c.results.forEach(function(x,i){if(x.id===id){a=x;ownIndex=i;}});if(a&&Number(a.rk)>0)return Number(a.rk);if(!a)return 0;var target=Number(a.time),ahead=0;c.results.forEach(function(x,i){var t=Number(x.time);if(Number.isFinite(t)&&(t<target||(t===target&&i<ownIndex)))ahead++;});return ahead+1}
  var medals={gold:0,silver:0,bronze:0},disciplineMedals={route:{gold:0,silver:0,bronze:0},nature:{gold:0,silver:0,bronze:0}};mine.forEach(function(c){var n=place(c),d=raceDiscipline(c);if(n===1){medals.gold++;disciplineMedals[d].gold++;}else if(n===2){medals.silver++;disciplineMedals[d].silver++;}else if(n===3){medals.bronze++;disciplineMedals[d].bronze++;}});
  var initials=String(r.name||'?').split(/\s+/).filter(Boolean).slice(0,2).map(function(w){return w.charAt(0)}).join('').toUpperCase()||'?';
  var top=isMine?'':'<div class="pf-top"><button class="ghost" data-act="backrank">← Retour au classement</button></div>';
  var avatar=avatarMap[id]||'',profileCat=normalizeCategory(r.cat),profileSex=normalizeSex(r.sex);var hero='<div class="pf-hero"><div class="pf-hero-head"><div class="pf-avatar" data-runner-profile-avatar="'+esc(id)+'" aria-hidden="true">'+(avatar?'<img src="'+esc(avatar)+'" alt="Photo de '+esc(r.name)+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%">':esc(initials))+'</div><div class="pf-id"><div class="pf-name">'+esc(r.name)+'</div><div class="pf-badges">'+(profileCat?'<span class="pf-badge">'+esc(profileCat)+'</span>':'<span class="pf-badge">Catégorie d’âge non renseignée</span>')+(profileSex?'<span class="pf-badge">'+(profileSex==='F'?'Femme':'Homme')+'</span>':'<span class="pf-badge">Sexe non renseigné</span>')+'</div></div></div>';
  var acts='<div class="pf-actions"><button class="ghost" data-act="shareProfile" data-v="'+esc(id)+'">↗ Partager ce profil</button><button class="btn" data-act="shareStory" data-v="'+esc(id)+'">▣ Créer ma Story ELO</button>'+(isMine?'':'<button class="'+(liked?'btn':'ghost')+'" data-act="togglelike" data-v="'+esc(id)+'" aria-label="Aimer ce profil">'+(liked?'❤️ Profil aimé':'♡ J’aime')+' · '+(S.likes[id]||0)+'</button>')+'</div>';
  var quick='<div class="pf-quick"><div class="pf-q"><b>'+total+'</b><span class="pf-q-label"><i class="pf-q-icon">🏁</i>Courses</span></div><div class="pf-q"><b>'+(medals.gold+medals.silver+medals.bronze)+'</b><span class="pf-q-label"><i class="pf-q-icon">🏅</i>Podiums</span></div><div class="pf-q"><b>'+(p&&p.n?formatElo(eloMax):'–')+'</b><span class="pf-q-label"><i class="pf-q-icon">📊</i>ELO maximum</span></div><div class="pf-q"><b class="'+(since>0?'up':since<0?'down':'')+'">'+(p&&p.n?(since>0?'+':since<0?'−':'')+formatElo(Math.abs(since)):'–')+'</b><span class="pf-q-label"><i class="pf-q-icon">📈</i>Progression</span></div></div>';
  var chronological=mine.slice().sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''));}),formRows=[],histIndex=1;chronological.forEach(function(c){var validResults=c.results.filter(function(a){return !a.pending&&!!a.id;});if(validResults.length<2||!validResults.some(function(a){return a.id===id}))return;var before=p&&p.hist?Number(p.hist[histIndex-1]):1500,after=p&&p.hist?Number(p.hist[histIndex]):before;histIndex++;var diff=Math.round(after-before);formRows.push({diff:diff,dist:c.dist||'Course',name:c.name||''});});formRows=formRows.slice(-4).reverse();var recentForm='<div class="pf-form-recent"><div class="pf-form-title">📈 Forme récente</div>'+(formRows.length?'<div class="pf-form-list">'+formRows.map(function(x){var barHeight=Math.max(5,Math.min(52,Math.abs(x.diff)*1.25));return '<div class="pf-form-item"><strong class="'+(x.diff>=0?'up':'down')+'">'+(x.diff>0?'+':'')+x.diff+'</strong><i class="pf-form-bar '+(x.diff>=0?'up':'down')+'" style="height:'+barHeight+'px" aria-hidden="true"></i><span>'+esc(x.dist)+'</span></div>';}).join('')+'</div>':'<p class="pf-section-copy">La forme récente apparaîtra après les prochaines courses classées.</p>')+'</div>';
  var thisYear=String(new Date().getFullYear()),yearRaces=mine.filter(function(c){return String(c.date||'').slice(0,4)===thisYear;}),yearKm=0,yearPodiums=0;yearRaces.forEach(function(c){var d=norm(c.dist||''),m=d.match(/([0-9]+(?:[.,][0-9]+)?)\s*km/);if(m)yearKm+=Number(m[1].replace(',','.'));else if(d.indexOf('semi')>=0)yearKm+=21.0975;else if(d.indexOf('marathon')>=0)yearKm+=42.195;var pos=place(c);if(pos<=3)yearPodiums++;});var yearSummary='<div class="card" style="margin-top:10px"><strong>Bilan '+thisYear+'</strong><div class="pf-quick"><div class="pf-q"><b>'+yearRaces.length+'</b><span>Courses</span></div><div class="pf-q"><b>'+yearKm.toFixed(1).replace('.',',')+'</b><span>Km connus</span></div><div class="pf-q"><b>'+yearPodiums+'</b><span>Podiums</span></div></div><p class="meta">Les kilomètres sont calculés uniquement lorsque la distance est renseignée ou reconnue.</p></div>';
  var profileSex=normalizeSex(r.sex),profileCategory=normalizeCategory(r.cat);
  var sexInfo=profileSex?{sex:profileSex,rank:rankIndex.sexRanks[id]||0,total:rankIndex.sexTotals[profileSex]||0}:null;
  var catInfo=profileSex&&profileCategory?{sex:profileSex,category:profileCategory,rank:rankIndex.categoryRanks[id]||0,total:rankIndex.categoryTotals[profileSex+"|"+profileCategory]||0}:null;
  var main='<div class="pf-overview"><div class="pf-overview-line"><span class="pf-overview-label">ELO</span><strong class="pf-overview-elo">'+(p&&p.n?formatElo(p.elo):'—')+'</strong>'+(p&&p.n?'<strong class="pf-overview-gain">'+(since>0?'+':since<0?'−':'')+formatElo(Math.abs(since))+'</strong><span class="pf-overview-since">depuis ses débuts</span>':'')+'</div><div class="pf-rank-cards"><div class="pf-rank-card"><span>Général</span><strong>'+(idx>=0?(idx+1)+'e / '+allRankedCount:'Non classé')+'</strong></div><div class="pf-rank-card"><span>'+(sexInfo?(sexInfo.sex==='F'?'Femmes':'Hommes'):'Sexe')+'</span><strong>'+(sexInfo?(sexInfo.rank?sexInfo.rank+'e / '+sexInfo.total:'Non classé'):'—')+'</strong></div><div class="pf-rank-card"><span>'+(catInfo?esc(catInfo.category)+' · '+(catInfo.sex==='F'?'Femmes':'Hommes'):'Catégorie')+'</span><strong>'+(catInfo?(catInfo.rank?catInfo.rank+'e / '+catInfo.total:'Non classé'):'—')+'</strong></div></div></div>';
  hero=hero+main+'</div>';
  var medalItems=[];
  function addMedal(count,icon,label,color){if(count>0)medalItems.push('<div class="pf-medal"'+(color?' style="border-color:'+color+'"':'')+'><span class="pf-medal-icon">'+icon+'</span><b>'+count+'</b><small>'+label+'</small></div>');}
  addMedal(disciplineMedals.route.gold,'🥇','Or · Route','#3B82F6');
  addMedal(disciplineMedals.route.silver,'🥈','Argent · Route','#3B82F6');
  addMedal(disciplineMedals.route.bronze,'🥉','Bronze · Route','#3B82F6');
  addMedal(disciplineMedals.nature.gold,'🥇','Or · Courses nature','#22C55E');
  addMedal(disciplineMedals.nature.silver,'🥈','Argent · Courses nature','#22C55E');
  addMedal(disciplineMedals.nature.bronze,'🥉','Bronze · Courses nature','#22C55E');
  var medalHTML='<div class="pf-medals">'+(medalItems.length?medalItems.join(''):'<p class="pf-section-copy">Aucune médaille obtenue pour le moment.</p>')+'</div>';
  var distanceKm=0,departments={};mine.forEach(function(c){var raw=String(c.dist||'').toLowerCase().replace(',','.');var match=raw.match(/(\d+(?:\\.\d+)?)\s*(km|kms|kilom[eè]tres?)/);if(match)distanceKm+=Number(match[1]);var dep=String(c.department||c.departement||'').trim();if(dep)departments[dep]=1;});
  var bestPlace=null;mine.forEach(function(c){var pl=place(c);if(Number.isFinite(Number(pl))&&(!bestPlace||Number(pl)<bestPlace))bestPlace=Number(pl);});
  var formSummary='<div class="pf-form-summary"><div><strong>'+total+'</strong><span>Courses disputées</span></div><div><strong>'+(distanceKm?distanceKm.toLocaleString('fr-FR',{maximumFractionDigits:1})+' km':'—')+'</strong><span>Distance cumulée connue</span></div><div><strong>'+Object.keys(departments).length+'</strong><span>Départements</span></div><div><strong>'+(bestPlace?bestPlace+'e':'—')+'</strong><span>Meilleur classement</span></div></div>';
  var records={};mine.forEach(function(c){var a=c.results.filter(function(x){return x.id===id})[0],key=c.dist||'Distance non renseignée';if(a&&Number.isFinite(Number(a.time))&&(!records[key]||Number(a.time)<records[key].time))records[key]={time:Number(a.time),race:c.name,date:c.date}});
  var recordHTML=Object.keys(records).sort(function(a,b){return a.localeCompare(b,'fr')}).map(function(k){return '<div class="pf-record"><div><b>'+esc(k)+'</b><small>'+esc(records[k].race)+'</small></div><strong>'+formatTime(records[k].time)+'</strong><button class="ghost pf-share-record" data-act="shareRecord" data-v="'+esc(id)+'" data-dist="'+escapeAttr(k)+'" aria-label="Partager le record '+escapeAttr(k)+'">↗ Partager</button></div>'}).join('');
  var races=mine.slice().sort(function(a,b2){return String(b2.date||'').localeCompare(String(a.date||''))});
  var hist=races.map(function(c){var a=c.results.filter(function(x){return x.id===id})[0],pl=place(c),rank=pl===1?'<span class="pf-history-medal gold">🥇 <b>1re place</b></span>':pl===2?'<span class="pf-history-medal silver">🥈 <b>2e place</b></span>':pl===3?'<span class="pf-history-medal bronze">🥉 <b>3e place</b></span>':pl+'e';return '<div class="pf-race"><div class="pf-race-main"><div class="pf-race-name">'+esc(c.name)+'</div><div class="pf-race-meta"><span class="pf-chip">'+esc(c.dist)+'</span> '+(c.date?new Date(c.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}):'Date non renseignée')+'</div></div><div class="pf-race-right"><div class="pf-time">'+formatTime(a.time)+'</div><div class="pf-place">'+rank+' / '+c.results.length+'</div><button class="ghost pf-share-record" data-act="shareRaceResult" data-v="'+esc(id)+'" data-race="'+escapeAttr(c.id)+'" aria-label="Partager ce résultat">↗ Partager</button>'+((isMine&&linkedRunner===id)||S.admin?'<button class="ghost" data-act="excludeProfileResult" data-v="'+esc(id)+'" data-race="'+escapeAttr(c.id)+'">Écarter de mon profil</button>':'')+'</div></div>'}).join('');
  var adminDelete=S.admin?'<div class="pf-admin-danger"><strong>Administration</strong><p>Profil créé par erreur ? Tu peux le déplacer dans la corbeille. Ses résultats seront conservés pour permettre sa restauration.</p><button class="pf-delete" data-act="delrunner" data-v="'+esc(id)+'">Placer ce profil dans la corbeille</button></div>':'';
  var dates=['Départ'];if(p&&p.hist&&p.hist.length>1){chronological.filter(function(c){return c.results.length>=2&&c.results.some(function(a){return a.id===id})}).forEach(function(c){dates.push(c.date?new Date(c.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'2-digit'}):'')})}
  var tab=S.profileTab||'overview';function tabButton(key,label){return '<button type="button" class="'+(tab===key?'active':'')+'" data-act="profiletab" data-v="'+key+'">'+label+'</button>';}var tabNav='<nav class="pf-tabs" aria-label="Rubriques du profil">'+tabButton('overview','Aperçu')+tabButton('records','Records ('+Object.keys(records).length+')')+tabButton('races','Courses ('+total+')')+tabButton('duel','Duel')+tabButton('infos','Infos')+'</nav>';
  var coinsInfo='<section class="card pf-coins-info" style="margin:12px 0;border:1px solid #9b741f;background:linear-gradient(135deg,#30230c,#172b3d);color:#f4d58a"><h3>🪙 ELOCOINS — comment en gagner ?</h3><p><strong>À chaque course officielle validée :</strong> +10 ELOCOINS pour le résultat enregistré.</p><p><strong>Bonus de classement :</strong> 1er = +100, 2e = +99, puis 1 pièce de moins par place jusqu’au 100e = +1. Au-delà de la 100e place, il n’y a pas de bonus de classement.</p><p><strong>Courses historiques :</strong> les résultats déjà enregistrés comptent également, une fois le compte coureur validé et relié au profil.</p><p><strong>Bonus de bienvenue :</strong> +50 ELOCOINS à la validation du compte, une seule fois. <strong>Parrainage :</strong> le filleul reçoit ces 50 ELOCOINS et son parrain reçoit +20 lorsque le compte du filleul est validé. Un seul parrain par filleul.</p><p>Chaque résultat de course ne peut être crédité qu’une seule fois par coureur et par épreuve. Chaque connexion au compte rapporte 10 ELOCOINS pour remercier les membres de leur fidélité et leur donner envie de revenir régulièrement.</p><div class="mt-4"><a href="boutique.html" class="inline-flex items-center justify-center gap-3 rounded-xl px-6 py-4 font-extrabold text-lg w-full" style="background:linear-gradient(135deg,#FFD166,#E7A928);color:#172B3D;border:2px solid #fff4c2;box-shadow:0 8px 26px #d6a83c55;text-decoration:none">🛍️ OUVRIR LA BOUTIQUE ELOCOINS <span aria-hidden="true">→</span></a></div></section>';var overviewPanel='<section class="pf-tab-panel '+(tab==='overview'?'active':'')+'" data-profile-panel="overview">'+coinsInfo+quick+recentForm+yearSummary+'<h3 class="profile-section-title">Médailles et distinctions</h3>'+medalHTML+'<h3 class="profile-section-title">Progression ELO</h3>'+eloDualChart(personalRouteState,personalNatureState,id)+'</section>';
  var recordsPanel='<section class="pf-tab-panel '+(tab==='records'?'active':'')+'" data-profile-panel="records"><h3 class="profile-section-title">Meilleurs temps</h3>'+(recordHTML||'<p class="empty">Aucun temps enregistré.</p>')+'</section>';
  var reassignRunnerOptions=S.admin?S.runners.filter(function(x){return x.id!==id&&!isAnonymousRunnerName(x.name);}).slice().sort(function(a,b){return String(runnerDisplayName(a)).localeCompare(String(runnerDisplayName(b)),"fr")||String(a.club||a.team||"").localeCompare(String(b.club||b.team||""),"fr");}).map(function(x){return '<option value="'+escapeAttr(runnerSelectionLabel(x))+'"></option>';}).join(""):"";
  var excludedHistory=excludedMine.map(function(c){var a=c.results.filter(function(x){return x.id===id})[0];return '<div class="pf-race"><div class="pf-race-main"><div class="pf-race-name">'+esc(c.name)+'</div><div class="pf-race-meta"><span class="pf-chip">'+esc(c.dist)+'</span> · Résultat écarté de ce profil</div></div><div class="pf-race-right pf-excluded-right"><div class="pf-time">'+formatTime(a.time)+'</div><div class="pf-excluded-actions"><button class="ghost" data-act="restoreProfileResult" data-v="'+esc(id)+'" data-race="'+escapeAttr(c.id)+'">Rétablir</button>'+(S.admin?'<input class="pf-reassign-select" type="search" list="profile-reassign-options-'+esc(id)+'" placeholder="Rechercher un nom…" aria-label="Rechercher le coureur de destination" data-role="reassign-target"><datalist id="profile-reassign-options-'+esc(id)+'">'+reassignRunnerOptions+'</datalist><button class="ghost" data-act="reassignProfileResult" data-v="'+esc(id)+'" data-race="'+escapeAttr(c.id)+'">Transférer</button>':'')+'</div></div></div>';}).join("");
  var coursesPanel='<section class="pf-tab-panel '+(tab==='races'?'active':'')+'" data-profile-panel="races"><h3 class="profile-section-title">Historique des courses</h3>'+(hist?'<div class="pf-history-list"'+(races.length>4?' style="max-height:420px;overflow-y:auto;padding-right:5px"':'')+'>'+hist+'</div>':'<p class="empty">Aucun résultat enregistré.</p>')+(isMine&&linkedRunner===id?'<h3 class="profile-section-title" style="margin-top:20px">Résultats écartés</h3>'+(excludedHistory||'<p class="meta">Aucun résultat écarté.</p>'):'')+'</section>';
  var duelPanel='<section class="pf-tab-panel '+(tab==='duel'?'active':'')+'" data-profile-panel="duel"><h3 class="profile-section-title">Duel — comparaison des performances</h3><div class="pf-compare-search"><input id="duelRunnerSearch" list="duelRunnerOptions" placeholder="Choisir un adversaire…" value="'+(duelOpponent?escapeAttr(runnerDisplayName(duelOpponent)):'')+'"><datalist id="duelRunnerOptions">'+compareOptions+'</datalist><button type="button" class="btn" data-act="duelRunner" data-v="'+escapeAttr(id)+'">Comparer</button></div>';
   if(duelOpponent){
     var opponentId=duelOpponent.id,opponentState=allState[opponentId+'|X'];
     var opponentRaces=S.races.filter(function(c){return (c.results||[]).some(function(a){return a.id===opponentId;});});
     var myElo=p&&p.n?formatElo(p.elo):null,oppElo=opponentState&&opponentState.n?formatElo(opponentState.elo):null;
     var myRank=idx>=0?idx+1:null,oppRank=rankIndex.global[opponentId]||null;
     var myMax=p&&p.hist&&p.hist.length?formatElo(Math.max.apply(null,p.hist)):null,oppMax=opponentState&&opponentState.hist&&opponentState.hist.length?formatElo(Math.max.apply(null,opponentState.hist)):null;
     var myProgress=p&&p.n?formatElo(p.elo-1500):null,oppProgress=opponentState&&opponentState.n?formatElo(opponentState.elo-1500):null;
     function duelCell(value,other,lowerWins){var a=lowerWins?fightTimeSeconds(value):Number(value),b=lowerWins?fightTimeSeconds(other):Number(other),valid=value!==null&&other!==null&&Number.isFinite(a)&&Number.isFinite(b),win=valid&&(lowerWins?a<b:a>b),loss=valid&&!win&&a!==b;return '<strong class="duel-cell '+(win?'is-best':loss?'is-worst':'')+'">'+(value===null?'—':String(value))+'</strong>';}
     function duelStat(label,left,right,lowerWins){return '<div class="duel-row"><span>'+label+'</span>'+duelCell(left,right,lowerWins)+duelCell(right,left,lowerWins)+'</div>';}
     var sharedRaces=mine.filter(function(c){return (c.results||[]).some(function(a){return a.id===opponentId;});});
     var duelWins=0,duelLosses=0,duelDraws=0;
     sharedRaces.forEach(function(c){var a=c.results.filter(function(x){return x.id===id;})[0],b=c.results.filter(function(x){return x.id===opponentId;})[0];if(!a||!b)return;var ta=fightTimeSeconds(a.time),tb=fightTimeSeconds(b.time);if(ta<tb)duelWins++;else if(ta>tb)duelLosses++;else duelDraws++;});
     var distanceKeys={};mine.forEach(function(c){var d=String(c.dist||'Distance non renseignée');if(opponentRaces.some(function(o){return String(o.dist||'Distance non renseignée')===d;}))distanceKeys[d]=1;});
     function bestFor(runnerId,dist){var best=null;S.races.forEach(function(c){if(String(c.dist||'Distance non renseignée')!==dist)return;var a=(c.results||[]).filter(function(x){return x.id===runnerId;})[0],t=a?fightTimeSeconds(a.time):null;if(t!==null&&Number.isFinite(t)&&(best===null||t<best))best=t;});return best===null?null:formatTime(best);}
     duelPanel+='<div class="duel-head"><span>INDICATEUR</span><strong>'+esc(r.name)+'</strong><strong>'+esc(duelOpponent.name)+'</strong></div><div class="duel-compare">'+duelStat('ELO',myElo,oppElo,false)+duelStat('Rang général',myRank,oppRank,true)+duelStat('Nombre de courses',total,opponentRaces.length,false)+duelStat('ELO maximum',myMax,oppMax,false)+duelStat('Progression ELO',myProgress,oppProgress,false)+'</div>';
     duelPanel+='<h3 class="profile-section-title">Meilleurs chronos — distances communes</h3>';
     duelPanel+=Object.keys(distanceKeys).length?'<div class="duel-compare">'+Object.keys(distanceKeys).sort(function(a,b){return a.localeCompare(b,'fr');}).map(function(d){return duelStat(d,bestFor(id,d),bestFor(opponentId,d),true);}).join('')+'</div>':'<p class="empty">Aucune distance commune enregistrée.</p>';
     duelPanel+='<h3 class="profile-section-title">Courses courues ensemble</h3><p class="pf-section-copy">'+sharedRaces.length+' course(s) commune(s) : '+duelWins+' victoire(s), '+duelLosses+' défaite(s) et '+duelDraws+' égalité(s).</p>';
     duelPanel+=fightScorePanelHTML(id,opponentId,r.name,duelOpponent.name,allState,myRank?myRank+'e':'Non classé',oppRank?oppRank+'e':'Non classé');
   }else{duelPanel+='<p class="empty">Choisis un adversaire pour comparer vos chiffres. Le meilleur résultat apparaît en vert.</p>';}
   var declaredRace=window.eloNextRaces&&window.eloNextRaces[id];
   duelPanel+='<div class="card" id="raceDuelPanel" style="margin-top:22px"><h3 class="profile-section-title">Défi sur une course</h3><p class="pf-section-copy">Lance un défi à un autre coureur sur ta prochaine course déclarée. Le défi devient officiel uniquement après son acceptation.</p>';
   if(linkedRunner===id&&declaredRace){duelPanel+='<p><strong>'+esc(declaredRace.race_name)+'</strong> · '+esc(declaredRace.distance||'Distance non renseignée')+' · '+esc(declaredRace.race_date||'')+'</p><label for="duelChallengeOpponentSearch">Adversaire ELO COURSE</label><input id="duelChallengeOpponentSearch" list="duelChallengeOpponentOptions" placeholder="Rechercher un coureur…"><datalist id="duelChallengeOpponentOptions">'+compareOptions+'</datalist><button class="btn" data-act="sendduelchallenge" data-v="'+esc(id)+'">Envoyer l’invitation</button>';}
   else if(linkedRunner===id){duelPanel+='<p class="empty">Déclare d’abord ta participation à une prochaine course dans l’onglet Infos pour lancer un défi.</p>';}
   else{duelPanel+='<p class="empty">Connecte-toi avec ton compte coureur pour lancer ou gérer tes défis.</p>';}
   duelPanel+='<div id="raceDuelChallenges"><p class="meta">Chargement des invitations…</p></div></div>';
   duelPanel+='</section>';
var infosPanel='<section class="pf-tab-panel '+(tab==='infos'?'active':'')+'" data-profile-panel="infos"><div id="profiledetails">'+profileDetailsHTML(id,isMine)+'</div>'+nextRaceHTML(id,isMine)+avatarEditorHTML(id,isMine)+'<div id="socialpanel" class="card"><p class="meta">Chargement des échanges…</p></div></section>';
  return '<div class="pf">'+top+hero+acts+tabNav+overviewPanel+recordsPanel+coursesPanel+duelPanel+infosPanel+adminDelete+'</div>';
}
function escapeAttr(s){return esc(s).replace(/'/g,'&#39;')}
async function shareRecordCard(runnerId,dist){
  var runner=S.runners.filter(function(x){return x.id===runnerId})[0];if(!runner)return;
  var best=null;S.races.forEach(function(c){if(String(c.dist||'')!==dist)return;var a=(c.results||[]).filter(function(x){return x.id===runnerId})[0];if(a&&Number.isFinite(Number(a.time))&&(!best||Number(a.time)<best.time))best={time:Number(a.time),race:c.name,date:c.date};});
  if(!best)return;
  var canvas=document.createElement('canvas');canvas.width=1200;canvas.height=630;var ctx=canvas.getContext('2d');
  var bg=ctx.createLinearGradient(0,0,1200,630);bg.addColorStop(0,'#071b35');bg.addColorStop(.62,'#12395b');bg.addColorStop(1,'#f28c18');ctx.fillStyle=bg;ctx.fillRect(0,0,1200,630);
  ctx.fillStyle='rgba(255,255,255,.07)';ctx.beginPath();ctx.arc(1080,90,250,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(40,630,260,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='bold 54px Arial';ctx.fillText('ELO',64,86);ctx.fillStyle='#ff941e';ctx.fillText('COURSE',190,86);
  ctx.fillStyle='#dce8f5';ctx.font='24px Arial';ctx.fillText('MAINE-ET-LOIRE · MAYENNE · SARTHE',66,125);
  ctx.fillStyle='#ffb52e';ctx.font='bold 42px Arial';ctx.fillText('MON RECORD PERSONNEL',66,205);
  ctx.fillStyle='#fff';ctx.font='bold 48px Arial';ctx.fillText(String(runner.name||'').toUpperCase().slice(0,28),66,285);
  ctx.fillStyle='rgba(255,255,255,.12)';roundRect(ctx,55,325,1090,185,24);ctx.fill();
  ctx.fillStyle='#fff';ctx.font='bold 36px Arial';ctx.fillText(dist.toUpperCase().slice(0,26),90,385);
  ctx.fillStyle='#ffb52e';ctx.font='bold 94px Arial';ctx.fillText(formatTime(best.time),86,478);
  ctx.fillStyle='#e5edf7';ctx.font='26px Arial';var raceLine=String(best.race||'Course').slice(0,50)+(best.date?'  •  '+new Date(best.date+'T12:00:00').toLocaleDateString('fr-FR'):'');ctx.fillText(raceLine,650,395,{maxWidth:450});
  ctx.fillStyle='#fff';ctx.font='bold 24px Arial';ctx.fillText('Bravo pour cette performance !',650,455);
  ctx.fillStyle='#dce8f5';ctx.font='22px Arial';ctx.fillText('www.elo-course.fr',66,575);ctx.fillText('Le running, notre passion !',850,575);
  function roundRect(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
  var blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/png')});if(!blob){alert('Impossible de créer la fiche de partage sur cet appareil.');return;}
  var file=new File([blob],'elo-course-record.png',{type:'image/png'});
  if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({title:'Mon record ELO COURSE',text:'Mon record personnel sur '+dist+' !',files:[file]});return;}catch(err){if(err&&err.name==='AbortError')return;}}
  var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='elo-course-record-'+String(runner.name||'coureur').toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.png';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},1500);alert('Ta fiche record a été téléchargée. Tu peux maintenant la partager.');
}
async function shareRaceResultCard(runnerId,raceId){
var runner=S.runners.filter(function(x){return x.id===runnerId})[0],race=S.races.filter(function(x){return String(x.id)===String(raceId)})[0];if(!runner||!race)return;
var result=(race.results||[]).filter(function(x){return x.id===runnerId})[0];if(!result)return;
var rank=Number(result.rk)||((race.results||[]).slice().sort(function(a,b){return Number(a.time||0)-Number(b.time||0)}).findIndex(function(x){return x.id===runnerId})+1);
var canvas=document.createElement('canvas');canvas.width=1200;canvas.height=630;var ctx=canvas.getContext('2d');
var bg=ctx.createLinearGradient(0,0,1200,630);bg.addColorStop(0,'#0B1724');bg.addColorStop(.65,'#172B3D');bg.addColorStop(1,'#278A50');ctx.fillStyle=bg;ctx.fillRect(0,0,1200,630);
ctx.fillStyle='#fff';ctx.font='bold 54px Arial';ctx.fillText('ELO COURSE',64,88);ctx.fillStyle='#B8C7D5';ctx.font='24px Arial';ctx.fillText('PAYS DE LA LOIRE · 5 DÉPARTEMENTS',66,130);
ctx.fillStyle='#35D878';ctx.font='bold 34px Arial';ctx.fillText('RÉSULTAT DE COURSE',66,220);ctx.fillStyle='#fff';ctx.font='bold 48px Arial';ctx.fillText(String(runner.name||'').toUpperCase().slice(0,30),66,290);
ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(56,330,1088,175);ctx.fillStyle='#fff';ctx.font='bold 32px Arial';ctx.fillText(String(race.name||'Course').slice(0,38),88,385);
ctx.fillStyle='#B8C7D5';ctx.font='24px Arial';ctx.fillText(String(race.dist||'Distance non renseignée')+' · '+(race.date?new Date(race.date+'T12:00:00').toLocaleDateString('fr-FR'):'Date non renseignée'),90,430);
ctx.fillStyle='#35D878';ctx.font='bold 66px Arial';ctx.fillText(formatTime(Number(result.time)||0),90,490);ctx.fillStyle='#fff';ctx.font='bold 34px Arial';ctx.fillText(rank+'e / '+(race.results||[]).length+' classés',720,480);ctx.fillStyle='#B8C7D5';ctx.font='22px Arial';ctx.fillText('elo-course.fr',66,575);
var blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/png')});if(!blob){alert('Impossible de créer la fiche de partage.');return;}var file=new File([blob],'elo-course-resultat.png',{type:'image/png'});
if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({title:'Mon résultat ELO COURSE',text:'Mon résultat sur '+race.name+' !',files:[file]});return;}catch(err){if(err&&err.name==='AbortError')return;}}
var url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='elo-course-resultat.png';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url)},1500);alert('Fiche résultat téléchargée.');}
async function shareRace(c){
  if(!c)return;
  var url=window.location.origin+publicRacePath(c);
  var title=String(c.name||'Course ELO COURSE')+(c.dist?' · '+c.dist:'');
  var date=c.date?new Date(c.date+'T12:00:00').toLocaleDateString('fr-FR'):'Date à confirmer';
  var sorted=(c.results||[]).filter(function(x){return !x.pending;}).slice().sort(function(a,b){return Number(a.rk||999999)-Number(b.rk||999999)||Number(a.time||0)-Number(b.time||0);});
  var first=sorted[0],runner=first&&S.runners.find(function(r){return r.id===first.id;});
  if(!window.QRCode||!QRCode.toCanvas){alert('Le générateur QR code ne s’est pas chargé. Vérifie ta connexion puis réessaie.');return;}
  var qr=document.createElement('canvas');
  try{await QRCode.toCanvas(qr,url,{width:220,margin:1,errorCorrectionLevel:'H',color:{dark:'#102238',light:'#ffffff'}});}catch(e){alert('Impossible de générer le QR code : '+(e.message||e));return;}
  var canvas=document.createElement('canvas');canvas.width=1200;canvas.height=630;var ctx=canvas.getContext('2d');
  var bg=ctx.createLinearGradient(0,0,1200,630);bg.addColorStop(0,'#071b35');bg.addColorStop(.58,'#12395b');bg.addColorStop(1,'#ef8618');ctx.fillStyle=bg;ctx.fillRect(0,0,1200,630);
  ctx.fillStyle='rgba(255,255,255,.06)';ctx.beginPath();ctx.arc(1070,70,260,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.arc(30,630,240,0,Math.PI*2);ctx.fill();
  // Silhouette originale d’un coureur en mouvement, intégrée au visuel.
  ctx.save();ctx.translate(825,120);ctx.globalAlpha=.20;ctx.strokeStyle='#fff';ctx.lineWidth=26;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.beginPath();ctx.arc(150,55,34,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(145,95);ctx.lineTo(100,205);ctx.lineTo(30,275);ctx.moveTo(100,205);ctx.lineTo(205,255);ctx.moveTo(128,130);ctx.lineTo(230,170);ctx.moveTo(128,130);ctx.lineTo(45,165);ctx.stroke();ctx.restore();
  var logo=document.querySelector('.brandcard img');
  if(logo&&logo.complete&&logo.naturalWidth){try{var ls=Math.min(180/logo.naturalWidth,105/logo.naturalHeight);ctx.drawImage(logo,48,28,logo.naturalWidth*ls,logo.naturalHeight*ls);}catch(e){}}
  ctx.fillStyle='#fff';ctx.font='bold 28px Arial';ctx.fillText('ELO COURSE',250,67);
  ctx.fillStyle='#ffb52e';ctx.font='bold 22px Arial';ctx.fillText('CLASSEMENT ELO',252,101);
  ctx.fillStyle='#dce8f5';ctx.font='18px Arial';ctx.fillText('PAYS DE LA LOIRE · 5 DÉPARTEMENTS',52,158);
  ctx.fillStyle='#ffb52e';ctx.font='bold 25px Arial';ctx.fillText('RÉSULTATS DE COURSE',55,225);
  ctx.fillStyle='#fff';ctx.font='bold 48px Arial';var raceName=String(c.name||'Course ELO COURSE');ctx.fillText(raceName.slice(0,30),55,286);
  ctx.fillStyle='#e6edf6';ctx.font='bold 27px Arial';ctx.fillText((c.dist||'Distance non renseignée')+'  ·  '+date,58,332);
  ctx.fillStyle='rgba(255,255,255,.13)';ctx.beginPath();ctx.roundRect?ctx.roundRect(52,370,730,145,20):ctx.rect(52,370,730,145);ctx.fill();
  ctx.fillStyle='#ffb52e';ctx.font='bold 22px Arial';ctx.fillText('COUREURS CLASSÉS',82,414);
  ctx.fillStyle='#fff';ctx.font='bold 42px Arial';ctx.fillText(String(sorted.length),82,470);
  if(runner){ctx.fillStyle='#dce8f5';ctx.font='bold 20px Arial';ctx.fillText('1er / 1re : '+String(runner.name||'').slice(0,28),250,430);ctx.fillStyle='#fff';ctx.font='bold 30px Arial';ctx.fillText(first.time?formatTime(Number(first.time)):'',250,478);}
  ctx.fillStyle='#dce8f5';ctx.font='19px Arial';ctx.fillText('Scannez pour consulter les résultats',830,390);
  ctx.fillStyle='#fff';ctx.fillRect(820,410,240,240);ctx.drawImage(qr,830,420,220,220);
  ctx.fillStyle='#fff';ctx.font='bold 18px Arial';ctx.fillText(window.location.host,55,585);
  ctx.fillStyle='#dce8f5';ctx.font='18px Arial';ctx.fillText('Le running, notre passion !',55,610);
  var blob=await new Promise(function(resolve){canvas.toBlob(resolve,'image/png');});
  if(!blob){alert('Impossible de créer l’image de partage sur cet appareil.');return;}
  var file=new File([blob],'elo-course-'+String(c.id).replace(/[^a-z0-9_-]/gi,'')+'.png',{type:'image/png'});
  try{if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({title:title,text:'Retrouvez cette course sur ELO COURSE.',url:url,files:[file]});return;}}catch(err){if(err&&err.name==='AbortError')return;}
  var objectUrl=URL.createObjectURL(blob),a=document.createElement('a');a.href=objectUrl;a.download=file.name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(objectUrl)},2000);
  if(navigator.clipboard&&navigator.clipboard.writeText){try{await navigator.clipboard.writeText(url);}catch(e){}}
  alert('Image téléchargée avec le QR code. Le lien direct de la course a aussi été copié si le navigateur l’autorise.');
}
function profileDetailsHTML(id,isMine){
  var d=runnerDetails[id]||{},strava=(d.strava_url||'').trim(),objective=(d.objective||'').trim(),motto=(d.motto||'').trim(),favoriteId=(d.favorite_race_id||''),favoriteRace=S.races.find(function(c){return c.id===favoriteId;}),safeStrava=/^https:\/\/(www\.)?strava\.com\/[^\s"'<>]+$/i.test(strava),html='<div class="card"><strong>Présentation</strong>';
  html+='<div class="pf-details-grid">';
  if(d.club)html+='<div class="pf-detail-tile"><small>CLUB</small><strong>'+esc(d.club)+'</strong></div>';
  if(d.city)html+='<div class="pf-detail-tile"><small>VILLE</small><strong>'+esc(d.city)+'</strong></div>';
  html+='</div>';
  if(motto)html+='<p style="font-size:18px;font-weight:800;color:var(--accent);margin:8px 0">« '+esc(motto)+' »</p>';
  if(d.bio)html+='<p style="white-space:pre-wrap">'+esc(d.bio)+'</p>';
  if(favoriteRace)html+='<div class="pf-detail-tile" style="margin-top:8px"><small>MA COURSE PRÉFÉRÉE</small><strong>'+esc(favoriteRace.name)+' · '+esc(favoriteRace.dist||'')+'</strong>'+(d.favorite_race_note?'<p>'+esc(d.favorite_race_note)+'</p>':'')+(d.favorite_race_photo_url&&/^https:\/\//i.test(d.favorite_race_photo_url)?'<img src="'+escapeAttr(d.favorite_race_photo_url)+'" alt="Photo de ma course préférée" style="width:100%;max-height:180px;object-fit:cover;border-radius:10px;margin-top:8px">':'')+'</div>';
  if(objective)html+='<div class="pf-detail-tile" style="margin-top:8px"><small>MON OBJECTIF</small><strong>'+esc(objective)+'</strong></div>';
  if(safeStrava)html+='<a class="pf-strava" href="'+escapeAttr(strava)+'" target="_blank" rel="noopener noreferrer">↗ Voir mon profil Strava</a>';
  if(!d.club&&!d.city&&!d.bio&&!objective&&!safeStrava&&!motto&&!favoriteRace)html+='<p class="meta">'+(isMine?'Ajoute ton club, ta ville, quelques mots et ton lien Strava.':'Ce coureur n’a pas encore renseigné sa présentation.')+'</p>';
  if(isMine&&linkedRunner===id){html+='<details open style="margin-top:10px"><summary style="cursor:pointer;font-weight:600">Modifier ma présentation</summary><label for="profileclub">Club</label><input id="profileclub" maxlength="80" value="'+escapeAttr(d.club||'')+'" placeholder="Mon club de running"><label for="profilecity">Ville</label><input id="profilecity" maxlength="80" value="'+escapeAttr(d.city||'')+'" placeholder="Ma ville"><label for="profilestrava">Lien vers mon profil Strava</label><input id="profilestrava" type="url" maxlength="250" value="'+escapeAttr(strava)+'" placeholder="https://www.strava.com/athletes/..."><label for="profileobjective">Mon objectif sportif</label><input id="profileobjective" maxlength="160" value="'+escapeAttr(objective)+'" placeholder="Ex. passer sous les 50 min au 10 km"><label for="profilemotto">Ma phrase sous mon nom</label><input id="profilemotto" maxlength="100" value="'+escapeAttr(motto)+'" placeholder="Ex. Toujours plus loin !"><label for="profilebio">Quelques mots sur moi</label><textarea id="profilebio" maxlength="500" rows="3" placeholder="Présente-toi en quelques mots…">'+esc(d.bio||'')+'</textarea><label for="profilefavorite">Ma course préférée</label><select id="profilefavorite"><option value="">Ne pas afficher</option>'+S.races.filter(function(c){return (c.results||[]).some(function(x){return x.id===id;});}).map(function(c){return '<option value="'+escapeAttr(c.id)+'"'+(favoriteId===c.id?' selected':'')+'>'+esc(c.name)+' · '+esc(c.dist||'')+'</option>';}).join('')+'</select><label for="profilefavoritenote">Un petit mot sur cette course (facultatif)</label><input id="profilefavoritenote" maxlength="180" value="'+escapeAttr(d.favorite_race_note||'')+'" placeholder="Pourquoi cette course ?"><label for="profilefavoritephoto">Photo de cette course (lien https:// facultatif)</label><input id="profilefavoritephoto" type="url" maxlength="500" value="'+escapeAttr(d.favorite_race_photo_url||'')+'" placeholder="https://…"><button class="ghost" data-act="saveprofiledetails">Enregistrer ma présentation</button><p class="msg" id="profiledetailmsg" role="status" aria-live="polite">'+esc(msg.profileDetails||'')+'</p></details>'}
  if(isMine&&linkedRunner===id){var priv=privateRunnerDetails[id]||{},linkedRunnerRecord=S.runners.find(function(x){return x.id===id;})||{};html+='<details style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">Mes informations personnelles (privées)</summary><p class="meta">Le sexe sert au classement. La date de naissance reste privée et n’apparaît jamais sur ton profil public.</p><label for="privateSex">Sexe</label><select id="privateSex"><option value="H"'+((priv.sex||linkedRunnerRecord.sex)==='H'?' selected':'')+'>Homme</option><option value="F"'+((priv.sex||linkedRunnerRecord.sex)==='F'?' selected':'')+'>Femme</option></select><label for="privateDob">Date de naissance (privée)</label><input id="privateDob" type="date" value="'+escapeAttr(priv.date_of_birth||'')+'"><label class="meta"><input id="privateTerms" type="checkbox"> Je confirme avoir relu et j’accepte les <a href="cgu.html" target="_blank" rel="noopener">conditions générales d’utilisation</a>.</label><label class="meta"><input id="privateConsent" type="checkbox"> J’accepte la publication de mon profil et de mes résultats.</label><button class="ghost" data-act="savePrivateDetails">Enregistrer mes informations privées</button><p class="msg" id="privateDetailsMsg" role="status" aria-live="polite">'+esc(msg.profilePrivate||'')+'</p></details>'; }
  return html+'</div>';
}
function avatarEditorHTML(id,isMine){
  if(!isMine||!linkedRunner||linkedRunner!==id)return '';
  return '<div class="card"><strong>Ma photo de profil</strong><p class="meta">Ajoute une vraie photo : elle apparaîtra dans ton profil et les comparaisons. Sans photo, tes initiales seront affichées.</p><input id="avatarfile" type="file" accept="image/jpeg,image/png,image/webp"><button class="ghost" data-act="uploadavatar">Enregistrer ma photo</button><p class="msg" id="avatarmessage"></p></div>';
}
function nextRaceHTML(id,isMine){
  var allowed=S.races.filter(function(c){return !c.demo&&['Klikego','Breizh Chrono','IPITOS'].indexOf(c.provider)>=0&&c.date&&c.date>=new Date().toISOString().slice(0,10)}).sort(function(a,b){return String(a.date).localeCompare(String(b.date))});
  var currentRace=window.eloNextRaces&&window.eloNextRaces[id];
  var html='<div class="card" id="nextracepanel"><strong>Ma prochaine course</strong>';
  if(currentRace)html+='<p>'+esc(currentRace.race_name)+' · '+esc(currentRace.distance)+' · '+new Date(currentRace.race_date+'T12:00:00').toLocaleDateString("fr-FR")+'</p>';
  else html+='<p class="meta">Aucune prochaine course annoncée.</p>';
  if(isMine&&linkedRunner===id){html+='<label for="nextrace">Choisir une course officielle</label><select id="nextrace"><option value="">Choisir une course…</option>'+allowed.map(function(c){return '<option value="'+esc(c.id)+'"'+(currentRace&&currentRace.race_id===c.id?' selected':'')+'>'+esc(c.name)+' · '+esc(c.dist)+' · '+esc(c.date)+' ('+esc(c.provider)+')</option>'}).join('')+'</select><button class="ghost" data-act="savenextrace">Enregistrer</button>'+(currentRace?'<button class="ghost" data-act="removenextrace">Retirer</button>':'')+'<p class="meta">Seules les courses futures importées depuis Klikego, Breizh Chrono ou IPITOS sont proposées.</p>'}
  return html+'</div>';
}
window.eloNextRaces=window.eloNextRaces||{};
async function loadSocial(id){
  window.eloSocialTarget=id;
  var panel=document.getElementById('socialpanel');if(!panel)return;
  try{
    // Chaque module social est chargé indépendamment : une table ou une policy
    // manquante ne doit pas bloquer les photos de profil.
    var safeQuery=function(promise,fallback){return promise.then(function(r){return r&& !r.error?r:fallback;}).catch(function(){return fallback;});};
    var [cr,nx,nt,likeState]=await Promise.all([
      safeQuery(sb.from('runner_comments').select('id,race_id,race_name,race_distance,race_date,target_runner_id,author_runner_id,parent_id,body,created_at').eq('target_runner_id',id).eq('hidden',false).order('created_at',{ascending:true}).limit(100),{data:[]}),
      safeQuery(sb.from('runner_next_races').select('*').eq('runner_id',id).maybeSingle(),{data:null}),
      linkedRunner===id?safeQuery(sb.from('runner_notifications').select('id,actor_runner_id,kind,created_at,read_at').eq('recipient_runner_id',id).order('created_at',{ascending:false}).limit(20),{data:[]}):Promise.resolve({data:[]}),
      safeQuery(sb.rpc('runner_profile_like_state',{p_target_runner_id:id}),{data:{like_count:0,liked_by_me:false}})
    ]);
    if(likeState&&likeState.data){
      var likeButton=document.querySelector('[data-act="togglelike"][data-v="'+CSS.escape(id)+'"]');
      if(likeButton){
        likeButton.textContent=(likeState.data.liked_by_me?'❤️ Profil aimé':'♡ J’aime')+' · '+Number(likeState.data.like_count||0);
        likeButton.className=likeState.data.liked_by_me?'btn':'ghost';
      }
      S.likes=S.likes||{};S.liked=S.liked||{};
      S.likes[id]=Number(likeState.data.like_count||0);
      S.liked[id]=!!likeState.data.liked_by_me;
    }
    // Ne charge que les photos utiles au profil affiché et aux auteurs de ses commentaires.
    var commentsForAvatars=cr.data||[],avatarIds=[id],opponentsForAvatar=[(S.profileComparisonOpponentByRunner||{})[id],(S.profileDuelOpponentByRunner||{})[id]];opponentsForAvatar.forEach(function(opponentForAvatar){if(opponentForAvatar&&avatarIds.indexOf(opponentForAvatar)<0)avatarIds.push(opponentForAvatar);});
    commentsForAvatars.forEach(function(c){if(c.author_runner_id&&avatarIds.indexOf(c.author_runner_id)<0)avatarIds.push(c.author_runner_id)});
    var av=avatarIds.length?safeQuery(sb.from('runner_avatars').select('runner_id,avatar_url').in('runner_id',avatarIds),{data:[]}):Promise.resolve({data:[]});
    av=await av;
    // Les informations personnelles sont facultatives. Une table non encore migrée
    // ne doit pas empêcher le chargement des commentaires, photos ou prochaines courses.
    try{var dq=await sb.from('runner_profile_details').select('runner_id,club,city,bio,objective,motto,favorite_race_id,favorite_race_note,favorite_race_photo_url').eq('runner_id',id).maybeSingle();if(!dq.error&&dq.data)runnerDetails[id]=dq.data;try{var sq=await sb.from('runner_profile_details').select('strava_url').eq('runner_id',id).maybeSingle();if(!sq.error&&sq.data)runnerDetails[id]=Object.assign(runnerDetails[id]||{},sq.data);}catch(ignoreStrava){}}catch(ignoreDetails){}
    if(linkedRunner===id){try{var pv=await sb.from('runner_signup_private').select('sex,date_of_birth').eq('user_id',authUser.id).maybeSingle();if(!pv.error&&pv.data)privateRunnerDetails[id]=pv.data;}catch(ignorePrivate){}}
    var detailsBox=document.getElementById('profiledetails');if(detailsBox)detailsBox.innerHTML=profileDetailsHTML(id,linkedRunner===id);
    if(av.data)av.data.forEach(function(x){avatarMap[x.runner_id]=x.avatar_url;var fightPortrait=document.querySelector('[data-fight-avatar-for="'+x.runner_id+'"]');if(fightPortrait)fightPortrait.src=x.avatar_url;});
    if(nx.data)window.eloNextRaces[id]=nx.data;else delete window.eloNextRaces[id];var nr=document.getElementById('nextracepanel');if(nr)nr.innerHTML=nextRaceHTML(id,!!(S.me===id));var challengePanel=document.getElementById('raceDuelPanel');if(linkedRunner===id&&challengePanel){var raceForChallenge=nx.data,opts=S.runners.filter(function(x){return x.id!==id&&!isAnonymousRunnerName(x.name);}).slice().sort(function(a,b){return String(a.name||'').localeCompare(String(b.name||''),'fr');}).map(function(x){return '<option value="'+escapeAttr(runnerSelectionLabel(x))+'"></option>';}).join('');challengePanel.innerHTML='<h3 class="profile-section-title">Défi sur une course</h3><p class="pf-section-copy">Lance un défi à un autre coureur sur ta prochaine course déclarée. Le défi devient officiel uniquement après son acceptation.</p>'+(raceForChallenge?'<p><strong>'+esc(raceForChallenge.race_name)+'</strong> · '+esc(raceForChallenge.distance||'Distance non renseignée')+' · '+esc(raceForChallenge.race_date||'')+'</p><label for="duelChallengeOpponentSearch">Adversaire ELO COURSE</label><input id="duelChallengeOpponentSearch" list="duelChallengeOpponentOptions" placeholder="Rechercher un coureur…"><datalist id="duelChallengeOpponentOptions">'+opts+'</datalist><button class="btn" data-act="sendduelchallenge" data-v="'+esc(id)+'">Envoyer l’invitation</button>':'<p class="empty">Déclare d’abord ta participation à une prochaine course dans l’onglet Infos pour lancer un défi.</p>')+'<div id="raceDuelChallenges"><p class="meta">Chargement des invitations…</p></div>';}
    if(linkedRunner===id){try{var dc=await sb.from('runner_duel_challenges').select('*').or('challenger_runner_id.eq.'+id+',opponent_runner_id.eq.'+id).order('created_at',{ascending:false}).limit(30);if(dc.error)throw dc.error;var box=document.getElementById('raceDuelChallenges'),names={};S.runners.forEach(function(x){names[x.id]=x.name;});if(box){var rows=dc.data||[];box.innerHTML='<h4>Mes défis et invitations</h4>'+(rows.length?rows.map(function(ch){var outgoing=ch.challenger_runner_id===id,other=outgoing?ch.opponent_runner_id:ch.challenger_runner_id,status=ch.status==='pending'?(outgoing?'En attente de réponse':'À confirmer'):ch.status==='accepted'?'Accepté':ch.status==='refused'?'Refusé':ch.status==='cancelled'?'Annulé':'Terminé',race=S.races.filter(function(c){return String(c.id)===String(ch.race_id);})[0],ra=race&&(race.results||[]).filter(function(x){return x.id===ch.challenger_runner_id;})[0],rb=race&&(race.results||[]).filter(function(x){return x.id===ch.opponent_runner_id;})[0],result='';if(ch.status==='accepted'&&ra&&rb){var ta=fightTimeSeconds(ra.time),tb=fightTimeSeconds(rb.time),winner=ta<tb?names[ch.challenger_runner_id]:ta>tb?names[ch.opponent_runner_id]:'Égalité',liveState=compute(undefined,'all'),eloA=liveState[ch.challenger_runner_id+'|X'],eloB=liveState[ch.opponent_runner_id+'|X'],eloGap=eloA&&eloB?formatElo(Math.abs(eloA.elo-eloB.elo)):'—';result='<p><strong>Résultat :</strong> '+esc(winner||'Égalité')+' · écart chrono '+formatTime(Math.abs(ta-tb))+' · écart ELO '+eloGap+'</p>';}else if(ch.status==='accepted'&&ch.race_date<new Date().toISOString().slice(0,10))result='<p class="meta">En attente de la publication des résultats.</p>';return '<div style="border-top:1px solid var(--line);padding:10px 0"><strong>'+esc(ch.race_name)+'</strong><div class="meta">'+esc(ch.distance||'')+' · '+esc(ch.race_date||'')+' · '+(outgoing?'Défi lancé à ':'Défi reçu de ')+esc(names[other]||'Coureur')+' · '+status+'</div>'+result+(ch.status==='pending'&&!outgoing?'<button class="btn" data-act="respondduelchallenge" data-v="'+esc(ch.id)+'" data-response="accepted">Accepter</button> <button class="ghost" data-act="respondduelchallenge" data-v="'+esc(ch.id)+'" data-response="refused">Refuser</button>':'')+(ch.status==='pending'&&outgoing?'<button class="ghost" data-act="cancelduelchallenge" data-v="'+esc(ch.id)+'">Annuler</button>':'')+'</div>';}).join(''):'<p class="meta">Aucun défi pour le moment.</p>');}}catch(err){var errBox=document.getElementById('raceDuelChallenges');if(errBox)errBox.innerHTML='<p class="meta">Le stockage des défis doit être activé dans Supabase avec le fichier SQL fourni.</p>';console.warn('Chargement des défis',err);}}
    var comments=cr.data||[],notifs=nt.data||[],names={};S.runners.forEach(function(r){names[r.id]=r.name});
    var html=(linkedRunner===id&&notifs.length?'<div><strong>Notifications</strong> <button class="ghost" data-act="readnotifications">Tout marquer comme lu</button>'+notifs.map(function(n){return '<p class="meta">'+esc(names[n.actor_runner_id]||'Un coureur')+' '+(n.kind==='reply'?'a répondu à ton commentaire':n.kind==='duel_invitation'?'t’a lancé un défi sur une course':n.kind==='duel_accepted'?'a accepté ton défi':n.kind==='duel_refused'?'a refusé ton défi':'a commenté ton profil')+' · '+new Date(n.created_at).toLocaleDateString('fr-FR')+'</p>'}).join('')+'</div>':'')+'<h3>Commentaires sur les courses</h3>';
    if(!comments.length)html+='<p class="meta">Pas encore de commentaire. Lance la discussion !</p>';
    html+=comments.map(function(c){var author=names[c.author_runner_id]||'Coureur ELO COURSE';return '<div style="border-top:1px solid var(--line);padding:10px 0;margin-left:'+(c.parent_id?'18px':'0')+'px"><div style="display:flex;align-items:center;gap:8px">'+(avatarMap[c.author_runner_id]?'<img src="'+esc(avatarMap[c.author_runner_id])+'" alt="" style="width:30px;height:30px;object-fit:cover;border-radius:50%">':'')+'<strong>'+esc(author)+'</strong><span class="meta"> · '+new Date(c.created_at).toLocaleDateString('fr-FR')+'</span></div><p>'+esc(c.body)+'</p><p class="meta">'+esc(c.race_name)+(c.race_distance?' · '+esc(c.race_distance):'')+'</p>'+(linkedRunner?'<button class="ghost" data-act="replycomment" data-v="'+esc(c.id)+'">Répondre</button> <button class="ghost" data-act="reportcomment" data-v="'+esc(c.id)+'">Signaler</button>':'')+((S.admin||linkedRunner===c.author_runner_id)?'<button class="ghost" data-act="deletecomment" data-v="'+esc(c.id)+'">Supprimer</button>':'')+'</div>'}).join('');
    if(linkedRunner)html+='<label for="commentrace">Course concernée</label><select id="commentrace"><option value="">Choisir une course du profil</option>'+S.races.filter(function(c){return c.results.some(function(a){return a.id===id})}).map(function(c){return '<option value="'+esc(c.id)+'">'+esc(c.name)+' · '+esc(c.dist)+'</option>'}).join('')+'</select><textarea id="commentbody" maxlength="1000" placeholder="Écrire un commentaire…"></textarea><button class="btn" data-act="postcomment">Publier</button>';
    else if(!linkedRunner)html+='<p class="meta">Connecte-toi avec un compte coureur lié à ton profil pour commenter.</p>';
    panel.innerHTML=html;
    var profile=document.querySelector('.pf-hero .pf-avatar');if(profile&&avatarMap[id]){profile.innerHTML='<img src="'+esc(avatarMap[id])+'" alt="Photo de profil" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';if(publicStyleData[String(id)])applyPublicRunnerStyle(id);}
  }catch(e){panel.innerHTML='<p class="meta">Les commentaires seront disponibles après l’activation de la base sociale.</p>';}
}
function refreshReferralUsage(){
  var input=document.getElementById('signupreferral');
  var banner=document.getElementById('referral-usage-banner');
  if(!input||!banner||!sb||typeof sb.rpc!=='function')return;
  var code=(input.value||'').trim().toUpperCase();
  if(!code){banner.innerHTML='<strong>Parrainage facultatif</strong><div class="meta">Si tu as un code, indique-le ici pour soutenir ton parrain et recevoir tes 50 ELO Coins après validation.</div>';return;}
  banner.innerHTML='<strong>Vérification du code '+esc(code)+'…</strong>';
  sb.rpc('elocoins_referral_usage',{p_code:code}).then(function(res){
    if(!document.getElementById('signupreferral')||document.getElementById('signupreferral').value.trim().toUpperCase()!==code)return;
    if(res.error){banner.innerHTML='<strong>Compteur temporairement indisponible</strong><div class="meta">Le code sera vérifié lors de l’enregistrement.</div>';return;}
    var used=Number(res.data)||0;
    if(used>=10){
      banner.style.borderColor='#F06B72';
      banner.innerHTML='<strong style="color:#F06B72">Code complet : 10/10 utilisations</strong><div class="meta">Ce code a atteint sa limite. Tu peux retirer ce code ou en saisir un autre.</div>';
    }else{
      banner.style.borderColor='#278A50';
      banner.innerHTML='<strong>Code disponible : '+used+'/10 utilisations</strong><div class="meta">Encore '+(10-used)+' place(s) disponible(s) avec ce code.</div>';
    }
  }).catch(function(){
    banner.innerHTML='<strong>Compteur temporairement indisponible</strong><div class="meta">Le code sera vérifié lors de l’enregistrement.</div>';
  });
}
function accountPanelHTML(){
  var html='<div class="card"><button class="ghost account-close" data-act="closeAccountPanel" aria-label="Fermer">✕</button><h3>Compte coureur</h3>';
  if(!authUser){
    html+='<p class="meta">Crée un compte ou connecte-toi pour rattacher ta fiche, ajouter ta photo et participer aux échanges.</p><div class="account-tabs"><button class="'+(accountMode==='signup'?'btn active':'ghost')+'" data-act="accountMode" data-v="signup">INSCRIPTION</button><button class="'+(accountMode==='login'?'btn active':'ghost')+'" data-act="accountMode" data-v="login">CONNEXION</button></div><label for="runneremail">E-mail</label><input id="runneremail" type="email" autocomplete="email" placeholder="Ton adresse e-mail"><label for="runnerpassword">Mot de passe (8 caractères minimum)</label><input id="runnerpassword" type="password" autocomplete="'+(accountMode==='login'?'current-password':'new-password')+'" placeholder="Ton mot de passe">';
    if(accountMode==='signup'){
      var chosen=getRunnerByName();
      var referralFromUrl='';try{referralFromUrl=(new URLSearchParams(window.location.search).get('parrain')||'').trim().toUpperCase();}catch(refErr){}
      html+='<div id="referral-usage-banner" class="account-step" style="display:block;border-color:#278A50;margin:10px 0 12px"><strong>Parrainage : chargement du compteur…</strong></div><label for="signupsex">Sexe (obligatoire)</label><select id="signupsex" required><option value="">Choisir…</option><option value="H">Homme</option><option value="F">Femme</option></select><label for="signupdob">Date de naissance (obligatoire, privée)</label><input id="signupdob" type="date" required><div class="account-step" style="display:block;margin:10px 0"><strong>Tu n’as pas encore de fiche coureur ?</strong><p class="meta">Renseigne ton nom et ton prénom ci-dessous. Ta fiche ELO sera créée automatiquement à 1 500 points, sans course.</p><label for="signupfullname">Nom et prénom (si aucune fiche existante)</label><input id="signupfullname" type="text" autocomplete="name" placeholder="Ex. Dupont Marie"></div><label for="signupreferral">Code parrain (facultatif)</label><input id="signupreferral" type="text" maxlength="32" autocomplete="off" placeholder="Code communiqué par ton parrain" value="'+esc(referralFromUrl)+'"><p class="meta">Un seul parrain peut être associé à ton compte. Le parrainage est définitif après validation du compte.</p><label class="meta"><input id="signupterms" type="checkbox"> J’accepte les <a href="cgu.html" target="_blank" rel="noopener">conditions générales d’utilisation</a> et j’ai pris connaissance de la <a href="confidentialite.html" target="_blank" rel="noopener">politique de confidentialité</a>.</label><label class="meta"><input id="signupconsent" type="checkbox"> J’accepte la publication de mon profil et de mes résultats sur ELO COURSE.</label><div id="signupguardianbox" class="account-step" style="display:none;margin:10px 0"><strong>Autorisation du représentant légal</strong><p class="meta">Ces informations ne sont demandées que si la date de naissance indique que la personne a moins de 18 ans.</p><label class="meta"><input id="signupguardian" type="checkbox"> Je confirme que mon représentant légal autorise cette inscription et la publication du profil et des résultats.</label><label for="signupguardianemail">E-mail du représentant légal</label><input id="signupguardianemail" type="email" placeholder="Adresse du représentant légal"></div><label for="runnersearch">Fiche coureur existante (facultatif)</label><input id="runnersearch" type="search" placeholder="Tape ton nom et prénom"><div id="runnersearchresults">'+(chosen?'<div class="account-step done">Fiche sélectionnée : '+esc(chosen.name)+'<span class="step-check">✓</span></div>':'<p class="meta">Recherche ton nom et prénom, puis choisis ta fiche.</p>')+'</div><button type="button" class="account-step account-step-action" data-act="focus_signup_identity">1. Renseigner tes informations et ton e-mail</button><button type="button" class="account-step account-step-action '+(chosen?'done':'')+'" data-act="focus_signup_runner">2. Choisir ta fiche coureur <span class="step-check">'+(chosen?'✓':'')+'</span></button><button class="btn account-choice" data-act="runner_signup">Créer mon compte</button>';
    }else html+='<button class="btn account-choice" data-act="runner_login">Me connecter</button>';
  }else if(!linkedRunner&&pendingRunner){html+='<p>Connecté : '+esc(authUser.email||'compte coureur')+'</p><p class="meta">Ta demande de rattachement est en attente de vérification par l’administration.</p><button class="ghost" data-act="runner_logout">Déconnexion</button>'}else if(!linkedRunner){html+='<p>Connecté : '+esc(authUser.email||'compte coureur')+'</p><p class="meta">Choisis ta fiche existante. Le rattachement sera vérifié avant activation.</p><label for="runnersearch">Fiche coureur</label><input id="runnersearch" type="search" placeholder="Tape ton nom et prénom"><div id="runnersearchresults"></div><button class="btn" data-act="runner_request_link">Demander le rattachement</button> <button class="ghost" data-act="runner_logout">Déconnexion</button>';
  }else html+='<p>Compte lié à ton profil coureur.</p><div class="card" style="margin:10px 0;border:1px solid #b88b2e;background:linear-gradient(135deg,#2b230f,#172b3d);color:#f5df9b"><strong>🎁 Invite tes amis sur ELO COURSE</strong><p class="meta" style="color:#f5df9b">Ton code personnel de parrainage</p>'+(referralCode?'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0"><strong style="font-size:20px;letter-spacing:.08em">'+esc(referralCode)+'</strong><button class="ghost" data-act="copyReferralLink">Copier mon lien</button><button class="ghost" data-act="copyReferralCode">Copier mon code</button></div><p><strong>'+Number(referralUsageCount||0)+'/10 utilisations</strong> · '+Math.max(0,10-Number(referralUsageCount||0))+' place(s) restante(s)</p><p class="meta" style="color:#f5df9b">Tu peux parrainer jusqu’à 10 filleuls. À la validation de son compte, chaque filleul reçoit 50 ELO Coins et tu reçois 20 ELO Coins. Chaque filleul ne peut avoir qu’un seul parrain.</p>':'<p class="meta">Ton code personnel sera disponible après la création de ton portefeuille ELO Coins.</p>')+'</div><div class="card" style="margin:10px 0;background:var(--surface)"><strong>Espaces de test isolés</strong><p class="meta">Prévisualise les deux espaces sans créer de vrai compte, publier de course ni modifier le classement.</p><button class="ghost" data-act="testPreview" data-v="runner">🏃 Tester l’espace coureur</button> <button class="ghost" data-act="testPreview" data-v="organizer">🏁 Tester l’espace organisateur</button></div><button class="ghost" data-act="runner_logout">Déconnexion</button>';
  html+='<p class="msg" id="runneraccountmsg" role="status">'+esc(msg.runnerAccount||'')+'</p></div>';return html;
}
function getRunnerByName(){return S.runners.filter(function(r){return r.id===window.selectedRunnerLink})[0]||null;}
async function refreshRunnerAuth(){var s=await sb.auth.getSession();var session=s.data.session;if(session){var day='';try{day=localStorage.getItem('elo-course-auth-day')||''}catch(e){}if(day&&day!==localDayKey()){await sb.auth.signOut();session=null;}else if(!day){rememberDailyLogin();}}authUser=session?session.user:null;linkedRunner=null;pendingRunner=null;elocoinsBalance=0;referralCode='';referralUsageCount=0;if(authUser){var a=await sb.from('runner_accounts').select('runner_id,status').eq('user_id',authUser.id).maybeSingle();if(a.data&&a.data.status==='approved'){linkedRunner=a.data.runner_id;S.me=linkedRunner;try{var headerAvatar=await sb.from('runner_avatars').select('avatar_url').eq('runner_id',linkedRunner).maybeSingle();if(!headerAvatar.error&&headerAvatar.data&&headerAvatar.data.avatar_url)avatarMap[linkedRunner]=headerAvatar.data.avatar_url;}catch(headerAvatarError){console.warn('Photo du compte indisponible :',headerAvatarError);}try{var dailyReward=await sb.rpc('elocoins_claim_daily_login_reward');if(!dailyReward.error&&dailyReward.data&&dailyReward.data.awarded){msg.runnerAccount='🎁 Bonus de connexion : +10 ELOCOINS ajoutés à ton portefeuille aujourd’hui !';}}catch(rewardError){console.warn('Bonus de connexion ELOCOINS indisponible :',rewardError);}}else if(a.data&&a.data.status==='pending'){pendingRunner=a.data.runner_id;}var w=await sb.from('elocoins_wallets').select('balance,referral_code').eq('user_id',authUser.id).maybeSingle();if(!w.error&&w.data){elocoinsBalance=Number(w.data.balance)||0;referralCode=String(w.data.referral_code||'').trim().toUpperCase();if(referralCode){var ru=await sb.rpc('elocoins_referral_usage',{p_code:referralCode});if(!ru.error)referralUsageCount=Math.max(0,Math.min(10,Number(ru.data)||0));}}} }
function publicProfileHTML(id){return runnerProfile(id,false)}

var publicStyleCache={},publicStyleData={};
function applyPublicRunnerStyle(runnerId){
  var key=String(runnerId),data=publicStyleData[key];
  if(!data)return;
  var frames=["frame-depart-72","frame-depart-53","frame-depart-49","frame-loire-blue","frame-podium-gold","frame-trail-cyan","frame-chrono-flame","frame-sprint-bolt","frame-royal-crown","frame-legend-prism"];
  var frameMap={frame_depart_72:"frame-depart-72",frame_depart_53:"frame-depart-53",frame_depart_49:"frame-depart-49",frame_loire_blue:"frame-loire-blue",frame_podium_gold:"frame-podium-gold",frame_trail_cyan:"frame-trail-cyan",frame_chrono_flame:"frame-chrono-flame",frame_sprint_bolt:"frame-sprint-bolt",frame_royal_crown:"frame-royal-crown",frame_legend_prism:"frame-legend-prism"};
  var targets=[];
  targets=targets.concat(Array.from(document.querySelectorAll("#v-me .pf-hero .pf-avatar[data-runner-profile-avatar],#v-rank .pf-hero .pf-avatar[data-runner-profile-avatar]")).filter(function(target){return String(target.getAttribute("data-runner-profile-avatar"))===key;}));
  if(String(linkedRunner)===key)targets=targets.concat(Array.from(document.querySelectorAll("#topinfo .top-account-frame-wrap")));
  targets.forEach(function(target){
    frames.forEach(function(c){target.classList.remove(c);});
    if(frameMap[data.frame_id])target.classList.add(frameMap[data.frame_id]);
  });
  var avatar=targets.filter(function(target){return target.classList.contains("pf-avatar");})[0];
  if(avatar){
    var badgeMap={badge_sarthe_72:"🏃",badge_mayenne_53:"🌿",badge_maine_loire_49:"💧",badge_bitume_route:"⏱️",badge_trail_nature:"⛰️",badge_peloton_100:"💚"};
    var chip=avatar.querySelector(".pf-equip-badge");
    if(chip)chip.remove();
    if(badgeMap[data.badge_id]){chip=document.createElement("span");chip.className="pf-equip-badge";chip.textContent=badgeMap[data.badge_id];chip.title="Badge ELO COURSE";avatar.appendChild(chip);}
  }
}
function loadPublicRunnerStyle(runnerId){
  var key=String(runnerId);
  if(publicStyleData[key]){applyPublicRunnerStyle(key);return;}
  if(publicStyleCache[key])return;
  publicStyleCache[key]=true;
  sb.rpc("elocoins_public_profile_style",{p_runner_id:key}).then(function(res){
    if(res.error){delete publicStyleCache[key];console.warn("Style public ELOCOINS indisponible",res.error);return;}
    publicStyleData[key]=res.data||{};
    var activeStyleProfile=S.view==="me"?S.me:(S.view==="accueil"?linkedRunner:S.publicProfile);
    if((S.view==="rank"||S.view==="me"||S.view==="accueil")&&String(activeStyleProfile)===key)applyPublicRunnerStyle(key);
  }).catch(function(err){delete publicStyleCache[key];console.warn("Style public ELOCOINS",err);});
}

function formatTime(t){var h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=Math.round(t%60);if(s===60){s=0;m++}return (h? h+':':'')+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')}
function rankPager(total,page,pages){
  if(pages<=1)return '';
  var nums=[],start=Math.max(1,page-2),end=Math.min(pages,page+2);
  if(start>1)nums.push(1);
  if(start>2)nums.push('…');
  for(var n=start;n<=end;n++)nums.push(n);
  if(end<pages-1)nums.push('…');
  if(end<pages)nums.push(pages);
  var h='<nav class="rank-pager" aria-label="Pages du classement"><button class="ghost" data-act="rankpage" data-v="'+Math.max(1,page-1)+'" '+(page===1?'disabled':'')+'>‹</button>';
  nums.forEach(function(n){h+=n==='…'?'<span class="meta rank-ellipsis">…</span>':'<button class="'+(n===page?'btn':'ghost')+'" data-act="rankpage" data-v="'+n+'" aria-current="'+(n===page?'page':'false')+'">'+n+'</button>'});
  h+='<button class="ghost" data-act="rankpage" data-v="'+Math.min(pages,page+1)+'" '+(page===pages?'disabled':'')+'>›</button></nav>';
  return h;
}
var CATORD=CATS.slice();
var CATLAB={CA:"Cadets",JU:"Juniors",ES:"Espoirs",SE:"Seniors",M0:"35-39 ans",M1:"40-44 ans",M2:"45-49 ans",M3:"50-54 ans",M4:"55-59 ans",M5:"60-64 ans",M6:"65-69 ans",M7:"70-74 ans",M8:"75-79 ans",M9:"80-84 ans",M10:"85 ans et plus"};
function modeSwitch(){var c=S.rankMode==="cat";return '<div class="seg" role="group" aria-label="Type de classement"><button class="'+(c?'ghost':'btn')+'" data-act="rankmode" data-v="all" aria-pressed="'+(!c)+'">Général</button><button class="'+(c?'btn':'ghost')+'" data-act="rankmode" data-v="cat" aria-pressed="'+c+'">Par catégorie</button></div>';}
function catGroups(st){
  var b=board(st,"X"),rows=b.ranked,map={},missing=0;
  rows.forEach(function(x){var sex=normalizeSex(x.r.sex),cat=normalizeCategory(x.r.cat);if(!sex||!cat){missing++;return;}var k=sex+"|"+cat;(map[k]||(map[k]=[])).push(x);});
  Object.keys(map).forEach(function(k){map[k].sort(function(a,c){return c.p.elo-a.p.elo;});map[k].forEach(function(x,i){x.pos=i+1;});});
  var keys=Object.keys(map).sort(function(a,c){var A=a.split("|"),B=c.split("|");return (A[0]===B[0]?0:(A[0]==="H"?-1:1))||(CATORD.indexOf(A[1])-CATORD.indexOf(B[1]));});
  return {map:map,keys:keys,missing:missing};
}
function catRankHTML(st){
  var h='<h2>Classement par catégorie d’âge</h2>'+modeSwitch()+typeChips();
  if(!S.runners.length)return h+'<p class="empty">'+(S.loading?'Chargement du classement…':'Aucun classement pour le moment.')+'</p>';
  var gr=catGroups(st);if(!gr.keys.length)return h+'<p class="empty">Aucune catégorie d’âge fiable disponible pour le moment.</p>';
  var sel=(S.catSel&&gr.map[S.catSel])?S.catSel:"";
  if(!sel){
    h+='<p class="meta" style="margin:0 0 10px">Le score ELO est identique au classement général. Les classements sont séparés entre hommes et femmes, puis par catégorie d’âge.</p><div class="catgrid">';
    gr.keys.forEach(function(k){var p=k.split("|"),rows=gr.map[k];h+='<button class="catcard" data-act="catsel" data-v="'+k+'" aria-label="Classement '+p[1]+' '+(p[0]==="F"?'femmes':'hommes')+', '+rows.length+' coureurs"><div class="cathead"><span class="num catname">'+p[1]+'</span><span class="meta">'+(p[0]==="F"?'Femmes':'Hommes')+' · '+rows.length+'</span></div><div class="meta" style="margin-bottom:6px">'+(CATLAB[p[1]]||'')+'</div>'+rows.slice(0,3).map(function(x,i){return '<div class="catline"><span class="num rk medal m'+(i+1)+'">'+(i+1)+'</span><span class="catn">'+esc(x.r.name)+'</span><span class="num catelo">'+Math.round(x.p.elo)+'</span></div>';}).join('')+'</button>';});
    h+='</div>';if(gr.missing)h+='<p class="meta" style="margin:12px 0 0">'+gr.missing+' coureur'+(gr.missing>1?'s':'')+' avec sexe ou catégorie d’âge non renseigné(e) ou invalide : exclu'+(gr.missing>1?'s':'')+' de ces classements.</p>';return h;
  }
  var p=sel.split("|"),full=gr.map[sel],rows=full.filter(function(x){return qOK(x.r.name);}),pageSize=100,pages=Math.max(1,Math.ceil(rows.length/pageSize));
  S.rankPage=Math.min(Math.max(1,Number(S.rankPage)||1),pages);var first=(S.rankPage-1)*pageSize,shown=rows.slice(first,first+pageSize);
  h+='<p><button class="ghost" data-act="catback">← Toutes les catégories</button></p><h3 class="catitle"><span class="num">'+p[1]+'</span> · '+(p[0]==="F"?'Femmes':'Hommes')+' <span class="meta">'+(CATLAB[p[1]]||'')+' · '+full.length+' coureur'+(full.length>1?'s':'')+'</span></h3>';
  h+='<label for="srch">Rechercher dans cette catégorie</label><input id="srch" placeholder="Nom ou prénom" value="'+esc(S.q||'')+'" enterkeyhint="search">';
  if(!rows.length)return h+'<p class="empty">Aucun coureur ne correspond à cette recherche.</p>';
  h+='<p class="meta" style="margin:0 0 8px">'+(first+1)+' à '+Math.min(first+pageSize,rows.length)+' sur '+rows.length+'</p>';
  h+=shown.map(function(x){return rowHTML(x,x.pos);}).join('')+rankPager(rows.length,S.rankPage,pages);
  h+='<p class="meta" style="margin:10px 0 0">Classement calculé à partir des coureurs ayant au moins '+MINR+' course(s) enregistrée(s). 100 coureurs par page.</p>';return h;
}
function rankHTML(st){
  if(eloPending[String(S.rankClass||"all")]===eloVersion)return '<h2>Classement</h2><p class="empty">Préparation du classement… Tu peux patienter quelques instants.</p>';
  if(S.rankMode==="cat")return catRankHTML(st);
  var g=groupPred(S.group),b=board(st,"X"),ranked=b.ranked.filter(function(x){return g(x.r.id)}),prov=b.prov.filter(function(x){return g(x.r.id)});
  var all=ranked.map(function(x,i){return {x:x,rank:i+1}}).concat(prov.map(function(x){return {x:x,rank:0}})).filter(function(item){return qOK(item.x.r.name)});
  var pageSize=100,pages=Math.max(1,Math.ceil(all.length/pageSize));
  S.rankPage=Math.min(Math.max(1,Number(S.rankPage)||1),pages);
  var first=(S.rankPage-1)*pageSize,shown=all.slice(first,first+pageSize);
  var h='<h2>Classement</h2><p class="meta" style="margin:0 0 8px">Classements séparés Route et Courses nature, par département et au niveau général.</p>'+modeSwitch()+typeChips()+groupSelect();
  if(!S.runners.length){
    h+='<p class="empty">'+(S.admin?'Aucun coureur pour le moment. Ajoute une course dans l’onglet Courses.':'Aucun classement pour le moment : les résultats seront ajoutés prochainement.')+'</p>'+(S.admin?'<button class="btn" data-act="demo">Charger un exemple</button>':'');
  }else if(!all.length){
    h+='<p class="empty">Aucun coureur ne correspond à cette recherche ou à ce filtre.</p>';
  }else{
    h+='<p class="meta" style="margin:0 0 8px">'+(first+1)+' à '+Math.min(first+pageSize,all.length)+' sur '+all.length+' coureurs affichés · '+S.runners.length+' au total</p>';
    h+=shown.map(function(item){return rowHTML(item.x,item.rank)}).join('');
    h+=rankPager(all.length,S.rankPage,pages);
    h+='<p class="meta" style="margin:10px 0 0">100 coureurs maximum par page. Le rang s’affiche après '+MINR+' '+(MINR===1?'course':'courses')+'.</p>';
  }
  return h;
}

function newsAdminHTML(){
  if(!S.admin)return '';
  var items=Array.isArray(siteDataExtra.editorialNews)?siteDataExtra.editorialNews:[];var combined=editorialNewsAdminCache.filter(function(base){return !items.some(function(custom){return custom.slug===base.slug;})&&!((siteDataExtra.editorialNewsDeleted||[]).indexOf(base.slug)>=0);}).concat(items);
  var sorted=combined.slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});
  var rows=sorted.map(function(item){
    return '<div class="card news-admin-row" data-news-search="'+esc(norm((item.title||'')+' '+(item.slug||'')+' '+(item.department||'')))+'" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0"><div style="flex:1;min-width:180px"><strong>'+esc(item.title||'Sans titre')+'</strong><div class="meta">'+esc(item.date||'')+' · '+esc(item.department||'')+' · '+(item.published===false?'Brouillon':'Publié')+'</div></div><button class="ghost" data-act="newsedit" data-v="'+esc(item.slug)+'">Modifier</button><button class="ghost danger" data-act="newsdelete" data-v="'+esc(item.slug)+'">Supprimer</button></div>';
  }).join('');
  return '<section class="card" id="admin-news-editor" style="margin:18px 0;border:1px solid #b7791f!important"><h2>📰 Gestion des actualités</h2><p class="meta">Créer, modifier, publier ou retirer un article. Les photos sont stockées dans l’espace public ELO COURSE.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><button class="btn" type="button" data-act="view" data-v="races">📊 Classement / résultats</button><button class="ghost" type="button" data-act="view" data-v="newsadmin">📰 Actualités</button></div><h3>Retrouver un article</h3><input id="news-admin-search" type="search" placeholder="Rechercher par titre, course, ville…" autocomplete="off" style="width:100%;margin-bottom:10px"><div id="news-admin-list">'+(rows||'<p class="meta">Aucun article personnalisé pour le moment. Les articles historiques restent affichés.</p>')+'</div><h3 id="news-form-title">Ajouter une actualité</h3><input type="hidden" id="news-original-slug" value=""><label for="news-title">Titre</label><input id="news-title" maxlength="150" placeholder="Titre de l’actualité"><label for="news-slug">Adresse de l’article (slug)</label><input id="news-slug" maxlength="100" placeholder="mon-actualite-course"><label for="news-date">Date</label><input id="news-date" type="date" value="'+new Date().toISOString().slice(0,10)+'"><label for="news-dept">Département</label><select id="news-dept"><option>Sarthe</option><option>Mayenne</option><option>Maine-et-Loire</option></select><label for="news-description">Résumé affiché dans la liste</label><textarea id="news-description" rows="2" maxlength="350" placeholder="Résumé de l’article"></textarea><label for="news-paragraphs">Texte de l’article (un paragraphe par ligne vide)</label><textarea id="news-paragraphs" rows="7" placeholder="Premier paragraphe…&#10;&#10;Deuxième paragraphe…"></textarea><label for="news-image-file">Photo de l’article (JPG, PNG ou WebP, 5 Mo maximum)</label><input id="news-image-file" type="file" accept="image/jpeg,image/png,image/webp"><label for="news-image">Adresse de la photo (remplie automatiquement après l’envoi)</label><input id="news-image" type="url" placeholder="https://…"><label for="news-sources">Sources (une par ligne : libellé | URL)</label><textarea id="news-sources" rows="3" placeholder="Site officiel | https://…"></textarea><label style="display:flex;align-items:center;gap:8px"><input id="news-published" type="checkbox" checked style="width:auto"> Publier cet article</label><p class="msg" id="news-admin-status" role="status"></p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="newssave">Enregistrer l’article</button><button class="ghost" data-act="newsclear">Nouvel article / effacer le formulaire</button></div></section>';
}

function trashHTML(){
  if(!S.admin)return '';
  var items=Array.isArray(S.trash)?S.trash:[];
  var body=items.length?items.slice().sort(function(a,b){return String(b.deletedAt||'').localeCompare(String(a.deletedAt||''))}).map(function(item){
    var r=item.runner||{},n=r.name||'Nom inconnu',count=(item.results||[]).length;
    return '<div class="card" style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><div style="min-width:0;flex:1"><strong>'+esc(n)+'</strong><div class="meta">'+count+' résultat(s) conservé(s) · '+(item.deletedAt?new Date(item.deletedAt).toLocaleDateString('fr-FR'):'date inconnue')+'</div></div><div style="display:flex;gap:7px;flex-wrap:wrap"><button class="ghost" data-act="restorerunner" data-v="'+esc(item.id)+'">Restaurer le profil</button><button class="pf-delete" data-act="purgerunner" data-v="'+esc(item.id)+'">Supprimer définitivement</button></div></div>';
  }).join(''):'<p class="empty">La corbeille est vide.</p>';
  var emptyButton=items.length?'<div style="display:flex;justify-content:flex-end;margin:0 0 12px"><button class="pf-delete" data-act="purgetrash">Vider la corbeille entièrement ('+items.length+')</button></div>':'';
  return '<section class="card" id="admintrash" style="margin:18px 0;border:1px solid #8e3d46!important"><h2>Corbeille administrateur ('+items.length+')</h2><p class="meta">Les profils placés ici ne figurent plus dans le classement. Leurs résultats sont conservés jusqu’à restauration ou suppression définitive.</p>'+emptyButton+body+'</section>';
}
function accueilHTML(st){
  var homeSeo='<section class="seo-intro" aria-labelledby="seo-home-title"><h1 id="seo-home-title">Classement Elo des coureurs en Maine-et-Loire, Mayenne et Sarthe</h1><p>ELO COURSE rassemble les résultats des courses à pied sur route et des courses nature en Maine-et-Loire (49), Mayenne (53) et Sarthe (72).</p><p>Consultez les classements, les chronos, les résultats des épreuves et les profils des coureurs. Les classements sont établis à partir des résultats de course publiés.</p></section>';
  var h='<section class="home-scope-title" aria-label="Types de courses ELO COURSE"><h2>COURSES SUR ROUTE ET COURSES NATURE</h2></section>'+homeSeo+'<section class="home-news-card" aria-label="Actualités ELO COURSE" style="margin:14px 0 20px;padding:16px 18px;border:1px solid #e58a32;border-radius:14px;background:linear-gradient(110deg,#352313,#172b3d);display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap"><div><div style="font-size:11px;font-weight:900;letter-spacing:.12em;color:#ffc18e">À LA UNE · 49 · 53 · 72</div><h2 style="margin:4px 0 5px;color:#ffad5c">Les actualités des courses près de chez vous</h2><p style="margin:0;color:#e0e8ef;font-size:14px"><a href="/actualites/agenda-running-sarthe-mayenne-maine-et-loire-decembre-2026" style="color:#fff;text-decoration:underline">Le calendrier de décembre</a> · <a href="/actualites/maine-et-loire-cross-es-haut-anjou-segre-decembre-2026" style="color:#fff;text-decoration:underline">Le cross de Segré</a> · <a href="/actualites/sarthe-guecel-yard-course-solidaire-guecelard-novembre-2026" style="color:#fff;text-decoration:underline">Le Guécé’yard</a></p></div><a href="/actualites" style="display:inline-flex;align-items:center;gap:8px;padding:11px 15px;border-radius:9px;background:#f08a32;color:#21150c;text-decoration:none;font-weight:900;white-space:nowrap">Lire les actualités →</a></section><section class="gem-home-hero"><div class="gem-hero-copy"><div class="gem-eyebrow"><span class="gem-live-dot"></span> LE CLASSEMENT RUNNING RÉGIONAL</div><h2>Chaque course<br><em>fait évoluer</em> ton ELO.</h2><p>Les résultats officiels du Maine-et-Loire, de la Mayenne et de la Sarthe réunis dans un classement unique. Retrouve les coureurs, leurs performances et leur progression.</p><div class="home-actions"><button class="btn gem-primary" data-act="view" data-v="rank">Explorer le classement <span aria-hidden="true">→</span></button><a class="btn" href="boutique.html" style="background:linear-gradient(135deg,#FFD166,#E7A928);color:#172B3D;font-weight:900;border:2px solid #fff4c2;box-shadow:0 6px 22px #d6a83c66;text-decoration:none">🛍️ Ouvrir la boutique ELOCOINS</a></div><div class="gem-trust"><span>✓ Résultats officiels · Classement dès une course · Profils coureurs</span></div></div><div class="gem-hero-art" aria-hidden="true"><div class="gem-ring gem-ring-one"></div><div class="gem-ring gem-ring-two"></div><div class="gem-runner-mark">ELO<span>+</span></div><div class="gem-art-label">49&nbsp; · &nbsp;53&nbsp; · &nbsp;72</div></div></section>';
  h+='<section class="home-training-card" aria-labelledby="home-training-title"><div class="home-training-mark" aria-hidden="true">ELO<span>+</span></div><div class="home-training-copy"><div class="home-training-kicker">ELO COURSE · PRÉPARATION PERSONNALISÉE</div><h2 id="home-training-title">Mon entraînement</h2><p>Prépare ta prochaine course avec un plan personnalisé, des séances détaillées et un calendrier que tu peux adapter à ton emploi du temps.</p><a class="home-training-link" href="https://elo-course.eu/training.html">Accéder à Mon entraînement <span aria-hidden="true">→</span></a></div></section>';
  h+='<nav class="home-shortcuts" aria-label="Accès rapides"><button type="button" class="home-shortcut" aria-pressed="false" data-act="view" data-v="rank" aria-label="Ouvrir le classement ELO"><span class="home-shortcut-icon" aria-hidden="true">🏆</span><span class="home-shortcut-copy"><strong>Classement ELO</strong><small>Voir les classements</small></span></button><button type="button" class="home-shortcut" aria-pressed="false" data-act="view" data-v="races" aria-label="Consulter les résultats des courses"><span class="home-shortcut-icon" aria-hidden="true">🏁</span><span class="home-shortcut-copy"><strong>Résultats</strong><small>Retrouver les courses</small></span></button><button type="button" class="home-shortcut" aria-pressed="false" data-act="view" data-v="upcoming" aria-label="Voir les courses à venir"><span class="home-shortcut-icon" aria-hidden="true">📅</span><span class="home-shortcut-copy"><strong>Courses à venir</strong><small>Préparer sa prochaine épreuve</small></span></button><button type="button" class="home-shortcut" aria-pressed="false" data-act="view" data-v="me" aria-label="Rechercher un profil coureur"><span class="home-shortcut-icon" aria-hidden="true">👤</span><span class="home-shortcut-copy"><strong>Coureurs</strong><small>Rechercher un profil</small></span></button></nav>';
  h+='<section class="home-course-explorer" aria-label="Explorer les courses par département" style="margin:22px 0;padding:17px;border:1px solid #38566b;border-radius:16px;background:linear-gradient(130deg,#142c40,#1b3b4c)"><div class="gem-eyebrow">AGENDA DES RÉSULTATS · 49 · 53 · 72</div><h3 class="home-section-title" style="margin:5px 0 7px">Explorer les courses</h3><p style="margin:0 0 13px;color:#cbd8e1;font-size:14px">Accède directement aux résultats de ton département ou consulte toutes les épreuves.</p><div class="department-tabs" role="group" aria-label="Choisir un département"><button class="btn gem-primary" data-act="home-racedepartment" data-v="Tous">Toutes les courses</button><button class="ghost" data-act="home-racedepartment" data-v="Sarthe">72 · Sarthe</button><button class="ghost" data-act="home-racedepartment" data-v="Mayenne">53 · Mayenne</button><button class="ghost" data-act="home-racedepartment" data-v="Maine-et-Loire">49 · Maine-et-Loire</button></div></section>';
  h+='<section class="home-latest-races-loader" aria-label="Dernières courses intégrées"><div class="gem-section-head"><div><div class="gem-eyebrow">LES DERNIÈRES ÉPREUVES</div><h3 class="home-section-title">Courses récemment intégrées</h3></div><button class="ghost" type="button" data-act="load-home-latest-races">Afficher les 3 dernières courses</button></div><div id="home-latest-races" aria-live="polite"></div></section>';
  h+='<div class="gem-footnote">Les classements sont établis à partir des résultats officiels des courses chronométrées. Un profil entre dans le classement ELO officiel dès une course.</div>';
  return h;
}
function raceDiscipline(c){return raceDisciplineValue(c)}
function raceDepartment(c){
  var raw=String(c.department||c.departement||c.dept||c.location||c.city||c.commune||'');
  var n=norm(raw);
  if(n.indexOf('loire atlantique')>=0||n.indexOf('loire-atlantique')>=0||/\b44\b/.test(raw))return 'Loire-Atlantique';
  if(n.indexOf('maine et loire')>=0||n.indexOf('maine-et-loire')>=0||/\b49\b/.test(raw))return 'Maine-et-Loire';
  if(n.indexOf('mayenne')>=0||/\b53\b/.test(raw))return 'Mayenne';
  if(n.indexOf('sarthe')>=0||/\b72\b/.test(raw))return 'Sarthe';
  if(n.indexOf('vendee')>=0||n.indexOf('vendée')>=0||/\b85\b/.test(raw))return 'Vendée';
  return 'Non renseigné';
}
function searchTermsMatch(haystack,query){
  var terms=norm(query).trim().split(/\s+/).filter(Boolean);
  var text=norm(haystack);
  return !terms.length||terms.every(function(term){
    if(text.indexOf(term)>=0)return true;
    if(term==="saint")return text.indexOf(" st ")>=0;
    if(term==="sainte")return text.indexOf(" ste ")>=0;
    if(term==="st")return text.indexOf(" saint ")>=0||text.indexOf(" sainte ")>=0;
    if(term==="ste")return text.indexOf(" sainte ")>=0;
    if(term==="44")return text.indexOf(" loire atlantique ")>=0;
    if(term==="49")return text.indexOf(" maine et loire ")>=0;
    if(term==="53")return text.indexOf(" mayenne ")>=0;
    if(term==="72")return text.indexOf(" sarthe ")>=0;
    if(term==="85")return text.indexOf(" vendee ")>=0;
    return false;
  });
}
function collectRaceSearchFields(value,out,depth){
  if(value==null||depth>3)return;
  if(typeof value==="string"||typeof value==="number"){out.push(String(value));return;}
  if(Array.isArray(value)){value.slice(0,40).forEach(function(v){collectRaceSearchFields(v,out,depth+1);});return;}
  if(typeof value==="object"){Object.keys(value).forEach(function(key){if(["results","participants","raw","html","image","logo","url","results_url","registration_url","poster_url"].indexOf(key)>=0)return;collectRaceSearchFields(value[key],out,depth+1);});}
}
function raceResultSearchText(items,title,byId){
  var names=[],raceFields=[];
  items.forEach(function(c){
    collectRaceSearchFields(c,raceFields,0);
    (c.results||[]).forEach(function(x){var r=byId[x.id],details=runnerDetails[x.id]||{};if(r)names.push(r.name||"",r.club||"",r.city||"",details.city||"",details.club||"");else names.push(x.pendingName||"",x.pendingCity||"");});
  });
  return norm([title].concat(raceFields,names).filter(Boolean).join(" "));
}
function ensureRaceCitiesLoaded(){
  if(raceCitiesLoaded||raceCitiesLoading)return raceCitiesLoading;
  var ids=[],seen=Object.create(null);
  S.races.forEach(function(c){(c.results||[]).forEach(function(x){if(x&&x.id&&!x.pending&&!seen[x.id]){seen[x.id]=1;ids.push(x.id);}});});
  if(!ids.length){raceCitiesLoaded=true;return Promise.resolve();}
  raceCitiesLoading=loadCitiesFor(ids).then(function(cities){
    Object.keys(cities||{}).forEach(function(id){runnerDetails[id]=Object.assign(runnerDetails[id]||{runner_id:id},{city:cities[id]});});
    raceCitiesLoaded=true;raceListCache=null;
    if(S.view==="races")refreshRaceSearchResults();
  }).catch(function(){raceCitiesLoaded=false;}).then(function(){raceCitiesLoading=null;});
  return raceCitiesLoading;
}
function getRaceListIndex(){
  // Reconstruire l'index des coureurs à chaque accès : S.runners peut être modifié
  // en place alors que le cache des courses reste valide.
  var byId=Object.create(null);
  S.runners.forEach(function(r){byId[String(r.id)]=r;});
  window.eloRunnerIndex=byId;
  if(raceListCache&&raceListCacheRaces===S.races&&raceListCacheRunners===S.runners)return raceListCache;
  var groups=Object.create(null),names=[],normalizedNames=[],seenNames=Object.create(null);
  for(var i=S.races.length-1;i>=0;i--){var c=S.races[i],key=norm(c.event||c.name)+'|'+String(c.date||'');(groups[key]=groups[key]||[]).push(c);var name=String(c.name||'');if(name&&!seenNames[name]){seenNames[name]=1;names.push(name);normalizedNames.push(norm(name).trim());}}
  var list=Object.keys(groups).map(function(k){return groups[k];});
  var indexed=list.map(function(items){var title=items[0].event||items[0].name;return {items:items,title:title,haystack:raceResultSearchText(items,title,byId)};});
  raceListCache={list:indexed,names:names,normalizedNames:normalizedNames};raceListCacheRaces=S.races;raceListCacheRunners=S.runners;
  return raceListCache;
}
function refreshRaceSearchResults(){
  var host=document.getElementById("race-search-results");
  if(!host)return;
  var temp=document.createElement("div");
  temp.innerHTML=racesHTML();
  var next=temp.querySelector("#race-search-results");
  if(next)host.innerHTML=next.innerHTML;
  else host.innerHTML='<div class="gem-result-empty">La recherche ne peut pas afficher les résultats. Recharge la rubrique Courses.</div>';
}
function refreshUpcomingSearchResults(){
  var host=document.getElementById("upcoming-search-results");
  if(!host)return;
  var temp=document.createElement("div");
  temp.innerHTML=upcomingHTML();
  var next=temp.querySelector("#upcoming-search-results");
  if(next)host.innerHTML=next.innerHTML;
  else host.innerHTML='<div class="gem-result-empty">La recherche ne peut pas afficher les courses à venir. Recharge la rubrique.</div>';
}

function duplicateRunnerCandidatesHTML(query){
  var q=norm(query||"").trim(),groups={},counts={};
  if(q.replace(/\s/g,"").length<3)return '<p class="meta">Tape au moins 3 caractères pour lancer la recherche. Les résultats seront limités aux 12 premiers groupes.</p>';
  S.races.forEach(function(race){(Array.isArray(race.results)?race.results:[]).forEach(function(result){if(result&&result.id)counts[String(result.id)]=(counts[String(result.id)]||0)+1;});});
  S.runners.forEach(function(runner){
    if(!runner||runner.id===undefined||runner.id===null||isAnonymousRunnerName(runner.name))return;
    var name=runnerDisplayName(runner),key=norm(name).trim();
    if(!key||key.indexOf(q)<0)return;
    if(!groups[key])groups[key]={name:name,profiles:[]};
    groups[key].profiles.push(runner);
  });
  var candidates=Object.keys(groups).map(function(key){
    var group=groups[key],cats=group.profiles.map(function(r){return normalizeCategory(r.cat)||String(r.cat||"").toUpperCase();});
    group.hasM6M7=cats.indexOf("M6")>=0&&cats.indexOf("M7")>=0;
    return group;
  }).filter(function(g){return g.profiles.length>1;}).sort(function(a,b){
    return (b.hasM6M7?1:0)-(a.hasM6M7?1:0)||b.profiles.length-a.profiles.length||a.name.localeCompare(b.name,"fr");
  }).slice(0,12);
  if(!candidates.length)return '<p class="meta">Aucun doublon potentiel trouvé pour cette recherche. Essaie le nom complet ou une autre orthographe.</p>';
  return '<p class="meta">'+candidates.length+' groupe(s) affiché(s), maximum 12. Les rapprochements M6/M7 sont affichés en priorité.</p>'+
    candidates.map(function(g){
      return '<div class="card" style="margin:8px 0;border:1px solid '+(g.hasM6M7?'#b88b2e':'var(--line)')+'">'+
        '<strong>'+esc(g.name)+'</strong> '+(g.hasM6M7?'<span class="gem-result-pill">Piste M6 → M7</span>':'')+
        '<div style="display:grid;gap:7px;margin-top:8px">'+g.profiles.map(function(r){
          var cat=normalizeCategory(r.cat)||String(r.cat||"Catégorie inconnue"),club=r.club||r.cl_name||r.team||r.club_name||"Club non renseigné";
          return '<div style="border-top:1px solid var(--line);padding-top:7px"><strong>'+esc(cat)+'</strong> · '+esc(club)+'<div class="meta">'+(counts[String(r.id)]||0)+' résultat(s) associé(s)</div></div>';
        }).join('')+'</div><p class="meta" style="margin:8px 0 0">À vérifier : compare les clubs, les dates et les chronos avant toute décision.</p></div>';
    }).join('');
}

var manualDuplicateSelection={a:null,b:null};
function manualDuplicatePickerHTML(target,query){
  var q=norm(query||"").trim();
  if(q.replace(/\s/g,"").length<3)return '<p class="meta">Tape au moins 3 caractères.</p>';
  var matches=S.runners.filter(function(r){return r&&r.id!==undefined&&r.id!==null&&!isAnonymousRunnerName(r.name)&&norm(runnerDisplayName(r)).indexOf(q)>=0;}).sort(function(a,b){return runnerDisplayName(a).localeCompare(runnerDisplayName(b),"fr");}).slice(0,8);
  if(!matches.length)return '<p class="meta">Aucun coureur trouvé.</p>';
  return '<div style="display:grid;gap:5px;margin-top:6px">'+matches.map(function(r){var label=runnerDisplayName(r)+' · '+(normalizeCategory(r.cat)||'Catégorie inconnue')+' · '+(r.club||r.cl_name||r.team||'Club non renseigné');return '<button type="button" class="ghost" style="text-align:left" data-act="dupmanualselect" data-target="'+target+'" data-id="'+esc(r.id)+'">'+esc(label)+'</button>';}).join('')+'</div>';
}
function manualDuplicatePanelHTML(){
  var pairs=Array.isArray(siteDataExtra.manualRunnerDuplicates)?siteDataExtra.manualRunnerDuplicates:[];
  function chosen(key){var r=manualDuplicateSelection[key];return r?runnerDisplayName(r)+' · '+(normalizeCategory(r.cat)||'Catégorie inconnue'):'Aucun profil sélectionné';}
  return '<div class="card" style="margin-top:12px"><h3>➕ Ajouter manuellement un doublon</h3><p class="meta">Pour deux fiches correspondant à la même personne, même si leurs noms sont différents. Cela enregistre un rapprochement sans fusionner les profils.</p>'+
    '<label for="dupManualSearchA">Premier coureur</label><input id="dupManualSearchA" type="search" autocomplete="off" placeholder="Tape au moins 3 caractères"><div id="dupManualResultsA"></div><p class="meta" id="dupManualChosenA">'+esc(chosen("a"))+'</p>'+
    '<label for="dupManualSearchB">Deuxième coureur</label><input id="dupManualSearchB" type="search" autocomplete="off" placeholder="Tape au moins 3 caractères"><div id="dupManualResultsB"></div><p class="meta" id="dupManualChosenB">'+esc(chosen("b"))+'</p>'+
    '<button type="button" class="btn" data-act="dupmanualadd">Enregistrer ce rapprochement</button><div id="dupManualPairs" style="margin-top:12px">'+(pairs.length?'<strong>Rapprochements manuels enregistrés ('+pairs.length+')</strong>'+pairs.map(function(p,i){var a=S.runners.filter(function(r){return String(r.id)===String(p.a)})[0],b=S.runners.filter(function(r){return String(r.id)===String(p.b)})[0];return '<div class="card" style="margin-top:6px"><strong>'+esc(a?runnerDisplayName(a):'Profil indisponible')+'</strong> ↔ <strong>'+esc(b?runnerDisplayName(b):'Profil indisponible')+'</strong><button type="button" class="ghost" data-act="dupmanualremove" data-index="'+i+'">Retirer ce rapprochement</button></div>';}).join(''):'<p class="meta">Aucun rapprochement manuel enregistré.</p>')+'</div></div>';
}
function publicRacePath(c){var slug=String(c&&c.name||'course').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'course';return '/course/'+slug+'--'+encodeURIComponent(String(c&&c.id||''));}
function racesHTML(){
  var selectedDept=window.raceDept||'Tous',searchText='',raceIndex=getRaceListIndex();
  var h='<section class="courses-head"><div class="gem-eyebrow">ELO COURSE · 49 · 53 · 72</div><h2>Résultats officiels des courses</h2><p>Retrouve les épreuves chronométrées, consulte les podiums et ouvre les classements complets. Les résultats affichés proviennent des données ELO COURSE ; les informations de département sont indiquées lorsqu’elles sont renseignées.</p><div class="courses-tabs"><button class="btn gem-primary" data-act="view" data-v="races" aria-current="page">Résultats des courses</button><button class="ghost gem-secondary" data-act="view" data-v="upcoming">Courses à venir</button>'+(S.admin?'<button class="ghost" data-act="view" data-v="newsadmin">📰 Gérer les actualités</button>':'')+'</div></section>'+(msg.sync?'<p class="msg" role="status">'+esc(msg.sync)+'</p>':'')+(msg.race?'<p class="msg" role="alert" style="font-weight:500;color:'+(/^(Aucun|Moins|Donne)/.test(msg.race)?'var(--down)':'var(--up)')+'">'+esc(msg.race)+'</p>'+(/retenus/.test(msg.race)?'<button class="btn" data-act="view" data-v="rank" style="margin-bottom:12px">Voir le classement</button>':''):'');
  if(S.admin)h+='<div class="admin-exit" style="margin:8px 0 16px"><span><strong>Mode administrateur actif</strong><br><span class="meta">Quitter l’administration et revenir au site public</span></span><button class="ghost" data-act="adminoff">Passer en vue visiteur</button></div>';
  h+='<div class="gem-results-tools"><div class="department-tabs" role="group" aria-label="Filtrer par département"><button class="'+(selectedDept==='Sarthe'?'active':'')+'" data-act="racedepartment" data-v="Sarthe">72 · Sarthe</button><button class="'+(selectedDept==='Mayenne'?'active':'')+'" data-act="racedepartment" data-v="Mayenne">53 · Mayenne</button><button class="'+(selectedDept==='Maine-et-Loire'?'active':'')+'" data-act="racedepartment" data-v="Maine-et-Loire">49 · Maine-et-Loire</button><button class="'+(selectedDept==='Tous'?'active':'')+'" data-act="racedepartment" data-v="Tous">Toutes</button></div></div>';
  if(S.races.length){
    var filtered=raceIndex.list.map(function(entry){var items=entry.items,current=items.filter(function(c){return c.id===S.open})[0]||items.slice().sort(function(a,b){return (b.results||[]).length-(a.results||[]).length;})[0]||items[0],dept=raceDepartment(current);return {items:items,current:current,title:entry.title,dept:dept,haystack:entry.haystack};}).filter(function(entry){return (selectedDept==='Tous'||entry.dept===selectedDept)&&searchTermsMatch(entry.haystack,searchText);});
    var visibleCount=filtered.length,limit=searchText?visibleCount:Math.max(30,Number(window.raceListLimit)||30);
    if(S.open){var openIndex=filtered.findIndex(function(entry){return entry.items.some(function(c){return c.id===S.open;});});if(openIndex>=limit)limit=openIndex+1;}
    var page=filtered.slice(0,limit);
    var cards=page.map(function(entry){
      var items=entry.items,current=entry.current,multi=items.length>1,title=entry.title,dept=entry.dept,haystack=entry.haystack;
      var select=multi?'<label class="meta" style="margin:8px 0 3px">Choisir la distance</label><select data-race-select="1" aria-label="Choisir la distance">'+items.map(function(c){return '<option value="'+esc(c.id)+'"'+(c.id===current.id?' selected':'')+'>'+esc(c.dist)+(norm(c.name)!==norm(title)?' · '+esc(c.name):'')+'</option>'}).join('')+'</select>':'';
      var ordered=(current.results||[]).slice().sort(function(a,b){return (a.rk||999999)-(b.rk||999999)||a.time-b.time}).slice(0,3);
      function podiumTime(t){if(!Number.isFinite(Number(t)))return '';var n=Number(t),hh=Math.floor(n/3600),mm=Math.floor(n%3600/60),ss=Math.round(n%60);return (hh?hh+':':'')+String(mm+(hh?0:0)).padStart(hh?2:2,'0')+':'+String(ss).padStart(2,'0')}
      var podium=ordered.length?'<div class="gem-result-podium">'+ordered.map(function(x,i){var runner=window.eloRunnerIndex&&window.eloRunnerIndex[x.id]||{name:x.pendingName||'Coureur à identifier'};return '<div class="gem-podium-item"><span class="gem-podium-rank">'+(x.rk||i+1)+'<sup>e</sup></span><strong>'+esc(runner.name)+'</strong><span>'+esc(podiumTime(x.time))+'</span></div>'}).join('')+'</div>':'';
      var provider=S.admin&&current.provider?'<span class="gem-result-pill">'+esc(current.provider)+'</span>':'';var raceCity=current.city||current.location||current.commune||current.town||"";var cityPill=raceCity?'<span class="gem-result-pill">📍 '+esc(raceCity)+'</span>':'';
      var date=current.date?new Date(current.date+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}):'Date non renseignée';
      var link=current.results_url||current.resultsUrl||current.url||'';
      var publicPageLink='<a class="gem-result-page-link" href="'+esc(publicRacePath(current))+'">Voir la fiche complète et le classement ↗</a>';
      var linkHtml=/^https:\/\//i.test(link)?'<a class="ghost" style="display:inline-block;text-decoration:none;margin-top:8px" href="'+esc(link)+'" target="_blank" rel="noopener">Résultats du chronométreur ↗</a>':'';
      var adminDistanceList=S.admin?'<div class="admin-race-distances"><div class="meta" style="margin:9px 0 5px;font-weight:700">Gestion individuelle des distances</div>'+items.map(function(c){return '<div class="admin-race-distance" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--line)"><span><strong>'+esc(c.dist)+'</strong><small style="display:block">'+c.results.length+' résultat(s) · '+esc(c.date||'Date non renseignée')+'</small></span><span style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><input aria-label="Nouvelle date pour '+esc(c.dist)+'" id="quick-race-date-'+esc(c.id)+'" type="date" value="'+esc(String(c.date||'').slice(0,10))+'" style="width:155px;margin:0;padding:7px 8px"><button class="ghost" data-act="savedaterace" data-v="'+esc(c.id)+'">Enregistrer date</button><button class="ghost danger" data-act="delrace" data-v="'+esc(c.id)+'">Supprimer cette distance</button></span></div>';}).join('')+'</div>':'';
      return '<article class="card gem-result-card" data-race-card="1" data-race-dept="'+esc(dept)+'" data-race-search="'+esc(haystack)+'"><div class="gem-result-title"><button class="ghost" data-act="openrace" data-v="'+esc(current.id)+'" aria-expanded="'+(S.open===current.id)+'">'+esc(title)+'</button><button type="button" class="gem-result-open-label" data-act="openrace" data-v="'+esc(current.id)+'" aria-expanded="'+(S.open===current.id)+'">'+(S.open===current.id?'Réduire le classement':'Afficher le classement')+'</button></div><div class="gem-result-meta"><span class="gem-result-pill dept">'+esc(dept==='Non renseigné'?'Département à préciser':dept)+'</span><span class="gem-result-pill">'+esc(current.dist||'Distance non précisée')+'</span><span class="gem-result-pill">'+esc(date)+'</span><span class="gem-result-pill">'+(current.results||[]).length+' résultats</span>'+cityPill+provider+'</div>'+select+podium+publicPageLink+(S.open===current.id?raceDetail(current):'')+linkHtml+adminDistanceList+'</article>';
    }).join('');
    var more=visibleCount>page.length?'<button class="ghost" style="display:block;width:100%;margin:12px 0" data-act="loadmoreraces" data-v="'+Math.min(visibleCount,limit+30)+'">Afficher les 30 courses suivantes ('+(visibleCount-page.length)+' restantes)</button>':'';
    h+='<div id="race-search-results"><p class="meta" id="race-results-count">'+page.length+' événement(s) affiché(s) sur '+visibleCount+' · '+S.races.length+' épreuves enregistrées. Les courses sans département renseigné restent visibles ; l’administration peut compléter cette information.</p><div class="racelist gem-racelist">'+(cards||'<div class="gem-result-empty">Aucun résultat ne correspond à cette recherche. Essaie un autre nom ou un autre département.</div>')+'</div>'+more+'</div>';
  }else h+='<div class="gem-result-empty">Aucun résultat de course enregistré pour le moment.</div>';
  var preferredDist=msg.dist||S.dist||"Semi-marathon";if(norm(preferredDist)==="all")preferredDist="Semi-marathon";var standardDist=DISTS.indexOf(preferredDist)>=0;
  var showAdminLogin=S.admin||adminLoginRequested;
  h+=!showAdminLogin?'':(!S.admin?adminGate():'<div id="pendingaccounts" class="card"><p class="meta">Chargement des demandes de rattachement…</p></div><section class="card" id="duplicate-runner-tools"><h2>🔎 Recherche de profils en double</h2><p class="meta">Recherche les coureurs portant le même nom. Les profils M6 et M7 sont signalés comme piste possible de changement de catégorie.</p><label for="duplicateRunnerSearch">Nom ou prénom du coureur</label><input id="duplicateRunnerSearch" type="search" autocomplete="off" placeholder="Ex. Dupont Jean"><div id="duplicateRunnerResults" aria-live="polite"><p class="meta">Saisis au moins 3 caractères pour afficher les profils à comparer.</p><div id="manual-duplicate-panel">'+manualDuplicatePanelHTML()+'</div></div></section><p>'+(S.runners.some(function(r){return r.demo})?'<button class="ghost" data-act="cleandemo">Retirer les données d’exemple</button> ':'')+'<button class="ghost" data-act="reset">Tout effacer</button></p><h2 style="margin-top:20px">Ajouter une course</h2><label for="cex">Rechercher une course déjà créée</label><input id="cex" type="search" autocomplete="off" placeholder="Tape au moins 2 lettres du nom"><div id="cexresults" class="card" hidden style="margin:6px 0 12px;padding:6px"></div><label for="cn">Nom</label><input id="cn" placeholder="Courir à Meslay" maxlength="60" value="'+esc(msg.name||"")+'"><label for="cdist">Distance de la course</label><select id="cdist">'+DISTS.map(function(d){return '<option value="'+esc(d)+'"'+(standardDist&&preferredDist===d?' selected':'')+'>'+esc(d)+'</option>'}).join("")+'<option value="Autre"'+(!standardDist?' selected':'')+'>Autre distance…</option></select><label for="cdistother">Distance personnalisée (facultatif)</label><input id="cdistother" type="text" maxlength="40" placeholder="Ex. 11 km, 12,5 km ou 22 km" value="'+esc(standardDist?"":preferredDist)+'"><p class="meta">Choisis une distance, puis indique séparément si la course est sur route ou en course nature.</p><label for="cprovider">Chronométreur / source</label><select id="cprovider"><option value="">Non renseigné</option><option>Klikego</option><option>Breizh Chrono</option><option>IPITOS</option><option>RaceScore</option><option>Autre</option></select><label for="cresulturl">Lien direct vers les résultats (facultatif)</label><input id="cresulturl" type="url" placeholder="https://…"><label for="crace-city">Ville / commune de la course</label><input id="crace-city" type="text" maxlength="80" placeholder="Ex. Le Mans, Sablé-sur-Sarthe"><label for="crace-dept">Département</label><select id="crace-dept"><option value="">À préciser</option><option>Maine-et-Loire</option><option>Mayenne</option><option>Sarthe</option></select><label for="crace-type">Type de course</label><select id="crace-type"><option value="route">Courses sur route</option><option value="nature">Courses nature</option></select><label for="cdate">Date</label><input id="cdate" type="date" value="'+(msg.date||new Date().toISOString().slice(0,10))+'"><p class="meta">Vérifie la date de l’épreuve avant chaque import. La date reste préremplie avec la dernière utilisée, même lorsque tu changes de course.</p><label for="ctxt">Résultats copiés depuis RaceScore, Klikego, Breizh Chrono ou IPITOS</label><textarea id="ctxt" placeholder="1 DUPONT Jean 1:25:40&#10;2 MARTIN Léa 1:27:02"></textarea><p class="msg" id="cmsg" role="alert"></p><button class="btn" data-act="addrace">Importer les résultats</button> <button class="ghost" data-act="addplannedrace">Créer une course à venir sans résultats</button><p class="meta">Chaque course est classée selon son département et son type (Route ou Course nature). Les formats RaceScore, Klikego, Breizh Chrono et IPITOS sont reconnus. Colle une page à la fois : elles s’ajoutent à la même course si le nom et la distance sont identiques. Les fiches des nouveaux coureurs sont créées automatiquement à partir des résultats. Les homonymes ambigus restent à vérifier.</p><h2 style="margin-top:20px">Sauvegarde</h2><p class="meta">Pour changer d’adresse ou d’appareil sans tout recoller : touche Exporter, copie tout le texte, puis colle-le ici sur le nouveau site et touche Restaurer.</p><textarea id="bk" placeholder="Le texte de sauvegarde apparaît ici"></textarea><div style="display:flex;gap:8px"><button class="btn" data-act="export">Exporter</button><button class="ghost" data-act="restore">Restaurer</button></div><p class="msg" id="bkmsg" role="alert"></p>');
  if(S.admin){
    h+=newsAdminHTML();
    h+=trashHTML();
  }
  return h;
}
function spark(h){
  if(h.length<2)return"";
  var mn=Math.min.apply(null,h),mx=Math.max.apply(null,h),w=240,ht=50,rg=(mx-mn)||1;
  var pts=h.map(function(v,i){return(i*w/(h.length-1)).toFixed(1)+","+(ht-(v-mn)/rg*(ht-8)-4).toFixed(1)}).join(" ");
  return '<svg viewBox="0 0 '+w+' '+ht+'" width="100%" height="50" role="img" aria-label="Évolution de l’Elo"><polyline points="'+pts+'" fill="none" stroke="var(--accent)" stroke-width="2"/></svg>';
}
function meHTML(st){
  var me=S.runners.filter(function(r){return r.id===S.me})[0],h='<h2>Profil</h2><div class="card"><strong>Rechercher une fiche coureur</strong><p class="meta">Retrouve le profil d’un coureur par son nom ou son prénom.</p><input id="profilelookup" type="search" placeholder="Ex. Martin, Durand…" autocomplete="off"><div id="profilelookupresults"></div></div>'+accountPanelHTML();
  if(!me)return h+'<p class="empty">Ton profil ELO apparaîtra ici une fois ton compte coureur rattaché à une fiche existante. Tu peux aussi consulter les profils depuis le classement.</p>';
  return h+runnerProfile(me.id,true)+'<p style="margin-top:14px"><button class="ghost" data-act="logout">Fermer mon profil</button> '+(S.admin?'<button class="ghost" data-act="reset" id="rst">Tout effacer</button>':'')+'</p>';
}
function raceDetail(c){
  var by={};S.runners.forEach(function(r){by[r.id]=r});
  function f(t){var h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=Math.round(t%60);if(s===60){s=0;m++}return h+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0")}
  var have={},mx=0;c.results.forEach(function(x){if(x.rk){have[x.rk]=1;if(x.rk>mx)mx=x.rk}});var gap=[];for(var k=1;k<=mx;k++)if(!have[k])gap.push(k);
  var note=S.admin&&mx?'<p class="meta" style="margin-top:8px">'+(gap.length?'Rangs manquants à contrôler : '+gap.join(", ")+'.':'Tous les rangs de 1 à '+mx+' sont présents.')+'</p>':'';
  var batchTools=S.admin&&Array.isArray(c.importBatches)&&c.importBatches.length?'<div class="card" style="margin:8px 0;border:1px solid #b7791f!important"><strong>Imports par blocs</strong><p class="meta">Chaque bloc peut être annulé séparément. Les fiches coureurs sont conservées pour ne pas risquer de supprimer un profil déjà utilisé ou lié à un compte.</p>'+c.importBatches.map(function(batch){return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid var(--line);padding:8px 0"><span><strong>'+Number(batch.resultCount||0)+' résultat(s)</strong><small class="meta" style="display:block">'+(batch.createdAt?new Date(batch.createdAt).toLocaleString("fr-FR"):"Date inconnue")+'</small></span><button class="ghost danger" data-act="deleteimportbatch" data-course="'+esc(c.id)+'" data-batch="'+esc(batch.id)+'">Annuler ce bloc</button></div>'}).join('')+'</div>':(S.admin?'<p class="meta">Aucun bloc d’import suivi pour cette ancienne course. Les prochains imports seront annulables séparément.</p>':'');var edit=S.admin?'<div class="card" style="margin:8px 0;background:var(--panel)"><strong>Modifier cette course</strong><label for="edit-dist-'+c.id+'">Distance exacte</label><input id="edit-dist-'+c.id+'" type="text" maxlength="40" value="'+esc(c.dist||"")+'" placeholder="Ex. 5 km, 11 km ou 22 km"><label for="edit-date-'+c.id+'">Date de la course</label><input id="edit-date-'+c.id+'" type="date" value="'+esc(String(c.date||"").slice(0,10))+'"><label for="edit-city-'+c.id+'">Ville / commune de la course</label><input id="edit-city-'+c.id+'" type="text" maxlength="80" value="'+esc(c.city||c.location||c.commune||"")+'" placeholder="Ex. Le Mans, Sablé-sur-Sarthe"><label for="edit-provider-'+c.id+'">Chronométreur</label><select id="edit-provider-'+c.id+'"><option value=""'+(!c.provider?' selected':'')+'>Non renseigné</option>'+['Klikego','Breizh Chrono','IPITOS','RaceScore','Autre'].map(function(x){return '<option'+(c.provider===x?' selected':'')+'>'+x+'</option>'}).join('')+'</select><label for="edit-dept-'+c.id+'">Département</label><select id="edit-dept-'+c.id+'"><option value=""'+(raceDepartment(c)==="Non renseigné"?' selected':'')+'>À préciser</option>'+['Maine-et-Loire','Mayenne','Sarthe'].map(function(x){return '<option value="'+x+'"'+(raceDepartment(c)===x?' selected':'')+'>'+x+'</option>'}).join('')+'</select><label for="edit-type-'+c.id+'">Type de course</label><select id="edit-type-'+c.id+'"><option value="route"'+(raceDiscipline(c)==="route"?' selected':'')+'>Courses sur route</option><option value="nature"'+(raceDiscipline(c)==="nature"?' selected':'')+'>Courses nature</option></select><label for="edit-url-'+c.id+'">Lien vers les résultats</label><input id="edit-url-'+c.id+'" type="url" value="'+esc(c.results_url||'')+'" placeholder="https://…"><label for="edit-event-'+c.id+'">Événement commun (facultatif)</label><input id="edit-event-'+c.id+'" type="text" maxlength="60" value="'+esc(c.event||"")+'" placeholder="Ex. Foulées de Solesmes"><p class="meta">Donne le même nom d’événement aux différentes épreuves pour les regrouper dans la liste.</p><button class="ghost" data-act="savecourse" data-v="'+c.id+'">Enregistrer</button></div>':'';
  return batchTools+edit+'<div style="display:flex;justify-content:flex-end;margin:8px 0"><button class="btn" data-act="shareRace" data-v="'+esc(c.id)+'">↗ Partager cette course</button></div>'+note+'<label for="race-runner-search">Rechercher un coureur dans cette course</label><input id="race-runner-search" type="search" autocomplete="off" value="'+esc(S.raceResultsQuery||'')+'" placeholder="Nom, prénom, ville ou rang…"><div id="race-result-list" style="margin-top:8px">'+raceResultsBody(c,by,f)+'</div>';
}
function raceResultsBody(c,by,formatRaceTime){
  var all=(c.results||[]).map(function(x,i){return {x:x,index:i,rank:Number(x.rk)||i+1,runner:by[x.id]||{name:x.pendingName||"?"}};});
  all.sort(function(a,b){return a.rank-b.rank||a.index-b.index;});
  var query=norm(S.raceResultsQuery||"").trim();
  if(query)all=all.filter(function(item){var r=item.runner||{},details=runnerDetails[r.id]||{};return searchTermsMatch([c.city,c.location,c.commune,c.town,r.name,r.club,r.city,details.club,details.city,item.x.pendingName,item.x.pendingCity,item.rank,formatRaceTime(item.x.time)].filter(Boolean).join(" "),query);});
  var pageSize=100,pages=Math.max(1,Math.ceil(all.length/pageSize));
  S.raceResultsPage=Math.min(Math.max(1,Number(S.raceResultsPage)||1),pages);
  var first=(S.raceResultsPage-1)*pageSize,shown=all.slice(first,first+pageSize);
  var html='<p class="meta" id="race-runner-search-count">'+(all.length?((first+1)+' à '+Math.min(first+pageSize,all.length)+' sur '):'')+all.length+' résultat(s)'+(query?' trouvé(s)':' au total')+' · '+(c.results||[]).length+' inscrits</p>';
  html+=shown.map(function(item){var x=item.x,r=item.runner,i=item.index;return '<div class="row" data-race-runner-row><span class="num rk">'+item.rank+'</span><div style="flex:1;min-width:0"><div class="nm">'+esc(r.name)+'</div><div class="meta">'+(x.pending?'À identifier · '+(x.reason==='doublon'?'plusieurs fiches possibles':(x.reason==='ville_a_verifier'?'ville à vérifier':'profil absent')):(r.cat||"")+(r.sex?" "+r.sex:""))+'</div></div><span class="num" style="font-size:20px">'+formatRaceTime(x.time)+'</span>'+(S.admin&&x.pending?'<button class="ghost" style="padding:5px 8px;margin-left:8px" data-act="resolvepending" data-course="'+esc(c.id)+'" data-result="'+esc(x.pendingKey)+'">Associer</button>':'')+(S.admin&&!x.pending?'<button class="ghost" style="padding:5px 8px;margin-left:8px" data-act="reassignresult" data-course="'+esc(c.id)+'" data-result="'+esc(x.id)+'">Réattribuer</button>':'')+(S.admin?'<button class="ghost" style="padding:5px 8px;margin-left:8px" data-act="delresult" data-course="'+esc(c.id)+'" data-result="'+esc(x.id||x.pendingKey)+'" data-result-index="'+i+'" aria-label="Supprimer uniquement cette ligne de résultat">Supprimer</button>':'')+'</div>';}).join('');
  if(all.length>pageSize){html+='<nav class="seg" aria-label="Pages des résultats" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:12px"><button class="ghost" data-act="racepage" data-v="1" '+(S.raceResultsPage===1?'disabled':'')+'>« Début</button><button class="ghost" data-act="racepage" data-v="'+Math.max(1,S.raceResultsPage-1)+'" '+(S.raceResultsPage===1?'disabled':'')+'>‹ Précédent</button><span class="meta">Page '+S.raceResultsPage+' / '+pages+'</span><label class="meta" for="race-page-jump">Aller à</label><input id="race-page-jump" type="number" min="1" max="'+pages+'" value="'+S.raceResultsPage+'" style="width:72px"><button class="ghost" data-act="racepage" data-v="'+Math.min(pages,S.raceResultsPage+1)+'" '+(S.raceResultsPage===pages?'disabled':'')+'>Suivant ›</button><button class="ghost" data-act="racepage" data-v="'+pages+'" '+(S.raceResultsPage===pages?'disabled':'')+'>Fin »</button></nav>';} 
  return html;
}
function adminGate(){
  return '<h2 style="margin-top:20px">Administration</h2><p class="meta">Connecte-toi avec ton compte administrateur ELO COURSE.</p><label for="admemail">Adresse e-mail</label><input id="admemail" type="email" autocomplete="username" placeholder="Adresse e-mail administrateur"><label for="adm">Mot de passe Supabase</label><input id="adm" type="password" autocomplete="current-password"><p class="msg" role="alert" style="color:var(--down)">'+esc(msg.adm||"")+'</p><button class="btn" data-act="login">Se connecter</button>';
}
function helpHTML(){
  return '<h2>Règlement du site ELO COURSE</h2><p><a href="reglement.html" target="_blank" rel="noopener" class="btn">Ouvrir le règlement complet — 10 articles</a></p>'+
  '<div class="card"><div class="nm">1. Le principe</div><p>ELO COURSE rassemble les résultats officiels des courses sur route et des courses nature en Maine-et-Loire (49), Mayenne (53) et Sarthe (72).</p><p>Chaque coureur possède une note ELO unique. Elle évolue selon ses résultats face aux autres participants, et non selon le seul temps brut réalisé.</p></div>'+
  '<div class="card"><div class="nm">2. Le classement ELO officiel – formule V2 en vigueur</div><p>Chaque coureur commence à <strong>1500 points</strong>. Dans une course, chaque participant est comparé aux autres : terminer devant un coureur constitue une victoire, terminer derrière une défaite et une égalité de temps un match nul.</p><p>Le résultat attendu est calculé à partir de l’écart entre les notes ELO : <strong>E = 1 ÷ (1 + 10<sup>((ELO adversaire − ELO coureur) / 400)</sup>)</strong>. À notes égales, chaque coureur a 50 % de chances théoriques de gagner.</p><p>La V2 tient également compte de l’écart relatif de chronométrage : <strong>g = |temps A − temps B| ÷ temps du plus rapide</strong>. Le multiplicateur appliqué est <strong>M = min(1,5 ; 1 + 0,5 × ln(1 + g / 0,01))</strong>. Il augmente progressivement le poids d’une confrontation lorsque l’écart de temps est plus important, dans la limite de 1,5.</p><p>La variation de chaque coureur est calculée sur l’ensemble des confrontations de la course. Le coefficient est <strong>K = 40</strong> si au moins l’un des deux coureurs en est à ses cinq premières courses ; il est <strong>K = 24</strong> lorsque les deux coureurs ont déjà disputé au moins cinq courses. Le calcul utilise les valeurs précises ; l’affichage ELO est arrondi à trois décimales.</p><p>Les temps sont comparés au sein d’une même épreuve : le calcul ne compare pas directement des chronos bruts entre distances différentes. Courir davantage ne fait pas automatiquement monter l’ELO ; seuls les résultats face aux autres participants le font évoluer.</p></div>'+
  '<div class="card"><div class="nm">3. Laboratoire et simulations ELO V2</div><p>Le Mode Ghost permet de simuler des confrontations, des chronos et des profils sans modifier le classement officiel. Les simulations sont indicatives : elles ne créent aucun résultat de course et ne créditent ni ne débitent de points ELO.</p><p>Les simulations doivent utiliser les paramètres de la formule ELO V2 décrite à l’article 2. Aucun résultat du Mode Ghost ne modifie les données officielles.</p></div>'+
  '<div class="card"><div class="nm">4. Comparaison des coureurs</div><p>La rubrique <strong>Comparaison</strong> permet de choisir librement deux profils et de consulter leurs notes ELO, leurs classements, leurs chronos, leurs statistiques, leurs courses communes et leurs confrontations passées. Cette comparaison est libre : aucune invitation ni acceptation n’est nécessaire.</p><p>Les cinq indicateurs présentés sont la vitesse, la force, l’ELO, la régularité et l’expérience. Les données disponibles sont affichées pour aider à comprendre les différences entre les deux profils.</p></div>'+
  '<div class="card"><div class="nm">5. Les duels : un défi accepté par les deux coureurs</div><p>La rubrique <strong>Duel</strong> sert à lancer un défi sportif sur une course précise. Le coureur choisit une épreuve à laquelle il participe, puis recherche son adversaire parmi les profils ELO COURSE ou les participants identifiés sur une plateforme de résultats comme Klikego.</p><p>Un participant trouvé sur une plateforme externe doit être correctement identifié et relié à son profil ELO COURSE. Une simple ressemblance de nom ne suffit pas pour fusionner deux profils.</p><p>L’invitation doit être <strong>acceptée par l’adversaire</strong> pour devenir un duel officiel. Celui-ci peut accepter ou refuser. En cas de refus, le duel est annulé sans pénalité. En l’absence de réponse, l’invitation reste en attente jusqu’à son expiration, selon le délai qui sera défini.</p><p>Après la course, le résultat est établi à partir du classement officiel publié par le chronométreur. Le duel ne peut être déclaré terminé avant que les résultats exploitables soient disponibles.</p></div>'+
  '<div class="card"><div class="nm">6. Les cinq jauges et le score du combat</div><p>Avant la course, les cinq jauges servent à comparer le profil des deux adversaires et à présenter un favori statistique. La pondération proposée pour le score comparatif est :</p><p><strong>ELO : 30 %</strong> – niveau officiel actuel du coureur.</p><p><strong>Force : 25 %</strong> – niveau des performances et des adversaires rencontrés.</p><p><strong>Vitesse : 20 %</strong> – performances chronométriques rapportées à des distances comparables.</p><p><strong>Régularité : 15 %</strong> – constance des performances d’une course à l’autre.</p><p><strong>Expérience : 10 %</strong> – quantité de résultats exploitables, sans récompenser automatiquement le simple fait d’avoir beaucoup couru.</p><p>Pour chaque critère, les deux parts comparatives sont ramenées à un total de 100. Le score final est la somme des cinq parts, chacune multipliée par son coefficient. Exemple de formule pour le coureur A : <strong>score A = 0,30 × ELO A + 0,25 × Force A + 0,20 × Vitesse A + 0,15 × Régularité A + 0,10 × Expérience A</strong>.</p><p>Le total des deux coureurs est donc de 100 points. Ce score indique le favori avant la course ; il ne remplace pas le résultat sportif réel. Le vainqueur du duel est déterminé par le classement officiel de l’épreuve et ses règles de classement.</p><p>La pondération est retenue comme base de simulation. Les formules détaillées et les contrôles de fiabilité des jauges doivent être vérifiés avant activation dans le site.</p></div>'+
  '<div class="card"><div class="nm">7. Quelles courses et quels résultats comptent ?</div><p>Le classement s’appuie sur les résultats officiels des courses chronométrées intégrées à ELO COURSE. Les courses prises en compte sont celles organisées en Maine-et-Loire, Mayenne et Sarthe. Les résultats doivent permettre d’identifier les coureurs, leur classement et, lorsque nécessaire, leur temps.</p></div>'+
  '<div class="card"><div class="nm">8. Un classement commun, des filtres par catégorie</div><p>Chaque coureur possède un seul ELO, séparé entre la route et les courses nature. Les filtres par sexe ou catégorie servent à consulter des classements spécifiques ; ils ne changent pas la note ELO.</p><p>Les catégories suivent les catégories d’âge de la Fédération française d’athlétisme. Elles évoluent selon les règles fédérales, notamment au changement de saison le 1er septembre.</p></div>'+
  '<div class="card"><div class="nm">9. Les données et les rectifications</div><p>Les fiches sportives peuvent être créées à partir des résultats importés. Un coureur peut demander une correction ou le retrait de sa fiche auprès de l’administration.</p></div>'+
  '<div class="card"><div class="nm">10. Les ELOCOINS : attribution et utilisation</div><p>Les ELOCOINS sont des crédits virtuels internes à ELO COURSE. Ils ne constituent ni une monnaie ayant cours légal, ni une somme d’argent, et ne sont pas convertibles en espèces.</p><p><strong>Bonus de bienvenue :</strong> 50 ELOCOINS sont crédités une seule fois lorsque le compte du nouveau coureur est validé par l’administration.</p><p><strong>Parrainage :</strong> lorsqu’un nouveau compte est créé avec le code d’un parrain puis validé par l’administration, le filleul reçoit 50 ELOCOINS et le parrain reçoit 20 ELOCOINS. Un filleul ne peut avoir qu’un seul parrain ; un parrain peut avoir plusieurs filleuls. Chaque récompense est attribuée une seule fois.</p><p><strong>Résultat de course :</strong> chaque résultat officiel enregistré et validé rapporte <strong>10 ELOCOINS</strong> au coureur concerné.</p><p><strong>Bonus de classement :</strong> un bonus supplémentaire est attribué aux 100 premiers : 100 ELOCOINS au 1er, 99 au 2e, puis une pièce de moins par place jusqu’à 1 ELOCOIN au 100e. À partir de la 101e place, aucun bonus de classement n’est ajouté.</p><p><strong>Historique :</strong> les résultats des courses déjà intégrées sont également pris en compte lorsqu’un compte coureur est validé et relié à son profil. Chaque couple coureur/course ne peut être récompensé qu’une seule fois, même si les données sont réimportées.</p><p>Chaque connexion au compte rapporte 10 ELOCOINS afin de récompenser la fidélité des membres et de les encourager à revenir régulièrement. Le crédit automatique des récompenses de course est prévu dans le module technique dédié.</p><p>Le solde et les opérations sont consultables depuis le compte coureur. Les crédits sont enregistrés dans un historique afin d’éviter les doubles attributions.</p></div><div class="card"><div class="nm">11. Signaler un bug</div><p>Un souci ? Décris ce qui s’est passé, la page concernée et l’appareil utilisé, puis envoie-le par e-mail.</p><textarea id="bugtxt" placeholder="Ce qui s’est passé, sur quelle page, et sur quel téléphone ou ordinateur"></textarea>'+(CONTACT?'<a class="btn" id="bugmail" style="display:inline-block;text-decoration:none" href="mailto:'+CONTACT+'?subject='+encodeURIComponent("Bug Elo Course")+'">Envoyer par e-mail</a>':'<p class="meta">L’adresse de contact sera ajoutée prochainement.</p>')+'</div>';
}

// Affiches vectorielles générées directement dans la carte : aucune dépendance aux fichiers statiques.
function upcomingHTML(){
  var deptList=['Maine-et-Loire','Mayenne','Sarthe'];
  var selectedDept=window.upcomingDept||'Tous',searchText=window.upcomingSearchText||'';
  if(deptList.indexOf(selectedDept)<0&&selectedDept!=='Tous')selectedDept='Tous';
  // Une annonce reste visible jusqu'au jour de la course inclus. Dès le lendemain, elle disparaît de l'agenda public sans être supprimée de la base.
  var today=localDayKey();
  var publicItems=upcomingCourses.filter(function(c){return c.is_published!==false&&String(c.race_date||'')>=today;});
  var allItems=publicItems.filter(function(c){return selectedDept==='Tous'||c.department===selectedDept;}).slice().sort(function(a,b){return String(a.race_date||'').localeCompare(String(b.race_date||''));});
  var items=allItems.filter(function(c){var fields=[];collectRaceSearchFields(c,fields,0);return searchTermsMatch(fields.join(" "),searchText);});
  var counts=deptList.map(function(d){return {name:d,count:publicItems.filter(function(c){return c.department===d;}).length};});
  var total=publicItems.length;
  var h='<section class="upcoming-hero"><div class="upcoming-territories" style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin:0 0 12px"><span style="background:#5A351B;color:#FFE7D2;border:1px solid #C17B45;padding:7px 12px;border-radius:20px;font-weight:800">49 · Maine-et-Loire</span><span style="background:#173F70;color:#DCEBFF;border:1px solid #4779B5;padding:7px 12px;border-radius:20px;font-weight:800">53 · Mayenne</span><span style="background:#174A3B;color:#D8F8E9;border:1px solid #3C9C75;padding:7px 12px;border-radius:20px;font-weight:800">72 · Sarthe</span></div><div class="upcoming-hero-copy"><div class="upcoming-kicker"><span class="upcoming-kicker-dot"></span> ELO COURSE · AGENDA RÉGIONAL</div><h2>À vos agendas.<br><em>Vos prochaines courses</em> commencent ici.</h2><p>Le calendrier des courses sur route, courses nature et trails en Maine-et-Loire, Mayenne et Sarthe. Trouve ton prochain rendez-vous sportif et accède directement aux informations d’inscription.</p><div class="upcoming-hero-actions"><span class="upcoming-total"><strong>'+total+'</strong> course(s) publiée(s)</span><button class="btn gem-primary" data-act="view" data-v="organizer">＋ Proposer une course</button></div></div><div class="upcoming-hero-art" aria-hidden="true"><div class="upcoming-orbit upcoming-orbit-one"></div><div class="upcoming-orbit upcoming-orbit-two"></div><div class="upcoming-calendar-icon"><span>CALENDRIER</span><strong> ELO<span>+</span></strong><i>🏁</i></div><div class="upcoming-art-caption">TROUVE TA PROCHAINE LIGNE DE DÉPART</div></div></section><section class="upcoming-intro-strip"><div><strong>Un agenda local, pensé pour les coureurs.</strong><span>ELO COURSE relaie les courses et donne accès aux informations officielles d’inscription.</span></div><div class="upcoming-dept-counts">'+counts.map(function(x){var code=x.name==='Maine-et-Loire'?'49':x.name==='Mayenne'?'53':'72';return '<span><b>'+x.count+'</b><span>'+x.name+'</span><small>'+code+'</small></span>';}).join('')+'</div></section><section class="courses-head upcoming-controls-head"><div class="gem-eyebrow">LE CALENDRIER</div><h2>Les prochaines épreuves</h2><p>Filtre les annonces par département ou recherche une course, une commune ou un organisateur.</p><div class="courses-tabs"><button class="ghost gem-secondary" data-act="view" data-v="races">Résultats des courses</button><button class="btn gem-primary" data-act="view" data-v="upcoming" aria-current="page">Courses à venir</button>'+(S.admin?'<button class="ghost" data-act="adminentry">Courses administration</button>':'')+'</div></section><div class="gem-results-tools"><input id="upcoming-search" class="gem-results-search" type="search" autocomplete="off" placeholder="Rechercher une course, une ville ou un organisateur…" value="'+esc(searchText)+'" aria-label="Rechercher une course, une ville ou un organisateur"></div><div class="department-tabs upcoming-department-tabs" role="group" aria-label="Filtrer les épreuves publiées par département" style="display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 22px;align-items:center"><button type="button" data-act="upcomingdept" data-v="Tous" aria-pressed="'+(selectedDept==='Tous'?'true':'false')+'" style="appearance:none;border:2px solid '+(selectedDept==='Tous'?'#F28C28':'#526579')+';background:'+(selectedDept==='Tous'?'linear-gradient(135deg,#F59E0B,#E87520)':'#172B3D')+';color:'+(selectedDept==='Tous'?'#172B3D':'#F3F6FA')+';padding:11px 20px;border-radius:999px;font-weight:900;font-size:14px;letter-spacing:.02em;box-shadow:'+(selectedDept==='Tous'?'0 5px 16px #E8752055':'0 2px 7px #0003')+';cursor:pointer">Toutes</button>'+['Sarthe','Mayenne','Maine-et-Loire'].map(function(d){var code=d==='Sarthe'?'72':d==='Mayenne'?'53':'49',base=d==='Sarthe'?'#23845F':d==='Mayenne'?'#347CC0':'#C66A2B',pale=d==='Sarthe'?'#E5F5EE':d==='Mayenne'?'#E8F1FC':'#FFF0E4',active=selectedDept===d;return '<button type="button" data-act="upcomingdept" data-v="'+d+'" aria-pressed="'+(active?'true':'false')+'" style="appearance:none;border:2px solid '+base+';background:'+(active?base:pale)+';color:'+(active?'#FFFFFF':'#203448')+';padding:11px 18px;border-radius:999px;font-weight:900;font-size:14px;letter-spacing:.01em;box-shadow:'+(active?'0 5px 16px '+base+'55':'0 2px 7px #0002')+';cursor:pointer">'+code+' · '+d+'</button>';}).join('')+'</div><div id="upcoming-search-results">';
  if(!allItems.length){
    h+='<div class="upcoming-empty"><div class="upcoming-empty-icon" aria-hidden="true">🏁</div><div class="upcoming-empty-kicker">LE CALENDRIER SE CONSTRUIT</div><h3>Les premières courses arrivent bientôt !</h3><p>Il n’y a pas encore d’épreuve publiée dans ce calendrier. Dès qu’une course sera ajoutée en Maine-et-Loire, Mayenne ou Sarthe, elle apparaîtra ici avec sa date, ses distances et son lien d’inscription.</p><div class="upcoming-empty-actions"><button class="btn gem-primary" data-act="view" data-v="organizer">＋ Ajouter une course au calendrier</button><span>Publication gratuite pour les organisateurs.</span></div></div></div>';
    return h;
  }
  h+='<p class="upcoming-results-count"><strong>'+items.length+'</strong> course(s) affichée(s) sur '+allItems.length+'</p>';
  if(!items.length){h+='<div class="gem-result-empty"><strong>Aucune course ne correspond à cette recherche</strong><p style="margin:6px 0 0">Essaie une autre ville, un autre nom ou un autre département.</p></div></div>';return h;}
  h+='<div class="upcoming-list">'+items.map(function(c){
    var dateLabel=c.race_date?new Date(String(c.race_date).slice(0,10)+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}):'Date à préciser';
    var dateStatus=c.is_editorial&&c.date_status==='estimated'?'<span class="chip upcoming-date-estimated">Date prévisionnelle · à confirmer</span>':'';
    var sourceLink=c.source_url&&/^https:\/\//i.test(c.source_url)?'<a class="ghost" href="'+esc(c.source_url)+'" target="_blank" rel="noopener noreferrer">Consulter la source ↗</a>':'';
    var discipline=c.discipline==='route'?'Courses sur route':c.discipline==='nature'?'Courses nature':c.discipline==='trail'?'Trail':'Discipline à préciser';
    var registration=c.registration_url&&/^https:\/\//i.test(c.registration_url)?'<a class="btn gem-primary upcoming-register-link" href="'+esc(c.registration_url)+'" target="_blank" rel="noopener noreferrer">Lien d’inscription ↗</a>':'<span class="upcoming-no-registration" role="note">Inscription non communiquée</span>';
    var posterSrc=c.poster_url&&/^https:\/\//i.test(c.poster_url)?c.poster_url:null;var poster=posterSrc?'<img class="upcoming-poster" style="display:block;width:100%;max-height:250px;object-fit:contain;border-radius:14px;background:#0B1724;margin:0 0 12px" src="'+esc(posterSrc)+'" alt="Affiche '+esc(c.race_name||'la course')+'" loading="lazy">':'';var adminPoster=S.admin&&!c.is_editorial?'<label style="display:inline-flex;align-items:center;gap:8px;padding:8px 11px;border:1px dashed var(--line);border-radius:10px;font-weight:700;cursor:pointer;margin:0 0 10px">＋ Ajouter / changer l’affiche<input type="file" data-upcoming-poster="'+esc(c.id)+'" accept="image/jpeg,image/png,image/webp" style="max-width:180px;font-size:12px"></label>':'';
    var subject=encodeURIComponent('Signalement annonce ELO COURSE : '+(c.race_name||''));
    var body=encodeURIComponent('Bonjour,\n\nJe souhaite signaler une annonce publiée dans ELO COURSE.\nCourse : '+(c.race_name||'')+'\nDate : '+(c.race_date||'')+'\nDépartement : '+(c.department||'')+'\nMotif du signalement :\n\nMerci.');
    var report=CONTACT?'<a class="ghost" href="mailto:'+encodeURIComponent(CONTACT)+'?subject='+subject+'&amp;body='+body+'">Signaler cette annonce</a>':'';
    var admin=S.admin&&!c.is_editorial?'<button class="ghost" data-act="deleteupcomingAdmin" data-v="'+esc(c.id)+'">Retirer (admin)</button>':'';
    return '<article class="card upcoming-card">'+poster+adminPoster+'<div class="upcoming-card-top"><span class="chip upcoming-discipline '+(c.discipline==='route'?'discipline-route':c.discipline==='nature'?'discipline-nature':c.discipline==='trail'?'discipline-trail':'')+'">'+discipline+'</span><span class="meta">'+esc(c.department)+'</span></div><h3>'+esc(c.race_name||'Course')+'</h3><p class="upcoming-date">◷ '+esc(dateLabel)+' '+dateStatus+'</p><p class="upcoming-card-details">'+[c.distance,c.location||c.city||c.commune].filter(Boolean).map(esc).join(' · ')+'</p>'+(c.organization_name?'<p class="meta">Organisé par '+esc(c.organization_name)+'</p>':'')+(c.description?'<p>'+esc(c.description)+'</p>':'')+'<div class="upcoming-actions">'+registration+sourceLink+report+admin+'</div></article>';
  }).join('')+'</div></div>';
  return h;
}

function organizerHTML(){
  var today=new Date().toISOString().slice(0,10);
  var h='<section class="org-hero"><div class="org-hero-copy"><div class="org-kicker">ELO COURSE · ESPACE ORGANISATEUR</div><h2>Votre course mérite sa place au calendrier.</h2><p>Associations, clubs et organisateurs : annoncez gratuitement vos épreuves en Maine-et-Loire, Mayenne et Sarthe.</p><div class="org-regions"><span>Maine-et-Loire</span><span>Mayenne</span><span>Sarthe</span></div><div class="org-promise"><strong>Publication immédiate</strong><span>Votre annonce apparaît sans attente de validation.</span></div></div><svg class="org-road-art" viewBox="0 0 320 210" role="img" aria-label="Illustration d’une route de course"><path d="M12 196 C82 152 75 116 142 104 S245 84 306 12" fill="none" stroke="#1b3d3a" stroke-width="74" stroke-linecap="round"/><path d="M12 196 C82 152 75 116 142 104 S245 84 306 12" fill="none" stroke="#54d69b" stroke-width="3" stroke-dasharray="13 13" stroke-linecap="round"/><circle cx="142" cy="104" r="11" fill="#f4f7fa"/><circle cx="142" cy="104" r="4" fill="#278A50"/></svg></section><div class="card org-form-card">';
  if(!authUser){h+='<div class="org-auth-panel" style="max-width:560px;margin:0 auto 18px;padding:18px;border:1px solid var(--line);border-radius:14px;background:var(--surface)"><h3 style="margin-top:0">Connexion organisateur</h3><p class="meta">Cet accès est distinct de l’inscription coureur. Tu peux utiliser une adresse déjà associée à un compte ELO COURSE.</p><label for="orgemail">Adresse e-mail</label><input id="orgemail" type="email" autocomplete="email" placeholder="Adresse e-mail"><label for="orgpassword">Mot de passe (8 caractères minimum à la création)</label><input id="orgpassword" type="password" autocomplete="current-password" placeholder="Mot de passe"><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn" data-act="org_login">Se connecter</button><button class="ghost" data-act="org_signup">Créer un compte organisateur</button></div><p class="msg" id="org-auth-msg" role="status">'+esc(msg.organizerAuth||'')+'</p><p class="meta">Un compte organisateur sert à publier et gérer les annonces de courses. Il ne crée pas de fiche coureur.</p></div>'; }
  else {
    var editing=window.editingUpcoming||null,existing=editing?upcomingCourses.filter(function(x){return x.id===editing&&x.user_id===authUser.id})[0]:null;
    h+='<div class="org-auth-status" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px"><span class="meta">Connecté à l’espace organisateur : <strong>'+esc(authUser.email||'compte ELO COURSE')+'</strong></span><button class="ghost" data-act="org_logout">Déconnexion organisateur</button></div><p class="meta">Les champs marqués d’un * sont obligatoires. Vérifie soigneusement les informations avant publication.</p><label for="orgname">Association / organisateur *</label><input id="orgname" maxlength="120" placeholder="Nom du club ou de l’association" value="'+esc(existing?existing.organization_name||'':'')+'"><label for="orgcontact">Nom du responsable *</label><input id="orgcontact" maxlength="120" placeholder="Prénom et nom" value="'+esc(existing?existing.contact_name||'':'')+'"><label for="orgemail">E-mail de contact *</label><input id="orgemail" type="email" value="'+esc(existing?existing.contact_email||authUser.email||'':authUser.email||'')+'"><label for="orgrace">Nom de la course *</label><input id="orgrace" maxlength="160" placeholder="Nom de l’épreuve" value="'+esc(existing?existing.race_name||'':'')+'"><label for="orgdate">Date de la course *</label><input id="orgdate" type="date" min="'+today+'" value="'+esc(existing?existing.race_date||'':'')+'"><label for="orgdept">Département *</label><select id="orgdept"><option value="">Choisir…</option>'+['Maine-et-Loire','Mayenne','Sarthe'].map(function(d){return '<option'+(existing&&existing.department===d?' selected':'')+'>'+d+'</option>'}).join('')+'</select><label for="orgdiscipline">Discipline *</label><select id="orgdiscipline"><option value="">Choisir…</option><option value="route"'+(existing&&existing.discipline==='route'?' selected':'')+'>Courses sur route</option><option value="nature"'+(existing&&existing.discipline==='nature'?' selected':'')+'>Courses nature</option></select><label for="orgdistance">Distance(s)</label><input id="orgdistance" maxlength="120" placeholder="Ex. 5 km, 10 km, 25 km" value="'+esc(existing?existing.distance||'':'')+'"><label for="orglocation">Lieu / commune</label><input id="orglocation" maxlength="160" placeholder="Commune, lieu de départ" value="'+esc(existing?existing.location||'':'')+'"><label for="orgwebsite">Lien inscriptions / site internet</label><input id="orgwebsite" type="url" placeholder="https://…" value="'+esc(existing?existing.registration_url||'':'')+'"><label for="orgposter">Affiche de la course (facultatif)</label><input id="orgposter" type="file" accept="image/jpeg,image/png,image/webp"><p class="meta">JPG, PNG ou WebP · 5 Mo maximum. Tu peux ajouter ou remplacer l’affiche à tout moment.</p>'+(existing&&existing.poster_url&&/^https:\/\//i.test(existing.poster_url)?'<div style="margin:8px 0 14px"><img id="orgposterpreview" src="'+esc(existing.poster_url)+'" alt="Affiche actuelle" style="display:block;width:100%;max-width:320px;max-height:220px;object-fit:contain;border-radius:12px;background:#0B1724"><span class="meta">Affiche actuellement publiée</span></div>':'<div id="orgposterpreviewbox" style="display:none;margin:8px 0 14px"><img id="orgposterpreview" alt="Aperçu de la nouvelle affiche" style="display:block;width:100%;max-width:320px;max-height:220px;object-fit:contain;border-radius:12px;background:#0B1724"></div>')+'<label for="orgmessage">Présentation de la course</label><textarea id="orgmessage" maxlength="3000" placeholder="Décris les parcours, horaires, ravitaillements…">'+esc(existing?existing.description||'':'')+'</textarea><section class="org-terms-panel" aria-labelledby="org-terms-title" style="margin:18px 0;padding:16px;border:1px solid var(--line);border-radius:12px;background:var(--surface)"><h3 id="org-terms-title" style="margin:0 0 8px">Avant de publier : les conditions d’utilisation</h3><p class="meta" style="margin:0 0 10px">Prends connaissance des règles applicables aux annonces organisateurs. La publication est immédiate après validation du formulaire.</p><details style="margin:10px 0"><summary style="cursor:pointer;font-weight:700;padding:8px 0">Lire les conditions applicables aux organisateurs</summary><div class="meta" style="line-height:1.65;padding:8px 0"><p><strong>1. Exactitude de l’annonce.</strong> Tu t’engages à fournir des informations exactes, à jour et suffisamment précises sur l’épreuve, sa date, son lieu, ses distances et ses modalités.</p><p><strong>2. Autorisation de publication.</strong> Tu confirmes être l’organisateur de l’événement ou être autorisé à publier l’annonce en son nom. Tu disposes des droits nécessaires sur les textes, affiches, photographies et liens transmis.</p><p><strong>3. Périmètre.</strong> Les annonces concernent uniquement les courses organisées en Maine-et-Loire, Mayenne et Sarthe. Tu dois choisir la discipline correspondant à l’épreuve : courses sur route ou courses nature.</p><p><strong>4. Publication et responsabilité.</strong> L’annonce est publiée immédiatement, sans validation préalable par ELO COURSE. Tu restes responsable des informations publiées et des éventuelles mises à jour. L’annonce ne vaut pas inscription officielle à la course.</p><p><strong>5. Signalement et retrait.</strong> Les visiteurs peuvent signaler une annonce. ELO COURSE se réserve le droit de retirer une annonce manifestement fausse, trompeuse, illicite, hors périmètre ou contraire aux présentes conditions.</p><p><strong>6. Gratuité.</strong> La publication d’une annonce organisateur est gratuite à la date de cette version des conditions. Toute évolution importante des modalités sera portée à la connaissance des utilisateurs.</p><p>Ces règles complètent les <a href="cgu.html" target="_blank" rel="noopener">conditions générales d’utilisation complètes</a>.</p></div></details><label for="orgterms" style="display:flex;gap:10px;align-items:flex-start;cursor:pointer;font-weight:600"><input id="orgterms" type="checkbox" required style="width:auto;min-width:18px;margin-top:3px"> <span>J’ai lu et j’accepte les conditions générales d’utilisation d’ELO COURSE, y compris les règles applicables aux organisateurs.</span></label><p class="meta" style="margin:8px 0 0">Cette acceptation est obligatoire. Sa date et la version acceptée seront enregistrées avec l’annonce.</p></section><p class="msg" id="orgmsg" role="status">'+esc(msg.organizer||'')+'</p><button class="btn" data-act="publishupcoming" data-v="'+esc(existing?existing.id:'')+'">'+(existing?'Enregistrer les modifications':'Publier ma course')+'</button> '+(existing?'<button class="ghost" data-act="canceleditupcoming">Annuler</button>':'')+'<p class="meta">En publiant, tu confirmes être autorisé à diffuser ces informations. Les annonces publiques peuvent être signalées et retirées en cas d’abus.</p>';
    var mine=upcomingCourses.filter(function(x){return x.user_id===authUser.id}).sort(function(a,b){return String(b.race_date).localeCompare(String(a.race_date));});
    h+='<h3 style="margin-top:20px">Mes courses publiées ('+mine.length+')</h3>'+(mine.length?mine.map(function(c){return '<div style="border-top:1px solid var(--line);padding:10px 0"><strong>'+esc(c.race_name)+'</strong><div class="meta">'+esc(c.race_date)+' · '+esc(c.department)+'</div><button class="ghost" data-act="editupcoming" data-v="'+esc(c.id)+'">Modifier</button> <button class="ghost" data-act="deleteupcoming" data-v="'+esc(c.id)+'">Retirer</button></div>';}).join(''):'<p class="meta">Tu n’as pas encore publié de course.</p>');
  }
  return h+'</div>';
}

function chronoHTML(){
  var h='<h2>Chronométreurs partenaires</h2><p class="meta">Les logos et noms des chronométreurs ayant donné leur accord pourront être ajoutés ici.</p>';
  if(!S.chronos.length) h+='<p class="empty">Aucun chronométreur ajouté pour le moment.</p>';
  h+='<div class="grid">'+S.chronos.map(function(c){return '<div class="card" style="text-align:center">'+(c.logo?'<img src="'+c.logo+'" alt="Logo '+esc(c.name)+'" style="max-width:180px;max-height:90px;object-fit:contain;margin:8px auto">':'')+'<div class="nm">'+esc(c.name)+'</div>'+(c.url?'<p><a href="'+esc(c.url)+'" target="_blank" rel="noopener">Site officiel</a></p>':'')+(S.admin?'<button class="ghost" data-act="delchrono" data-v="'+c.id+'">Supprimer</button>':'')+'</div>'}).join('')+'</div>';
  if(S.admin) h+='<h2 style="margin-top:20px">Ajouter un chronométreur</h2><label for="chname">Nom du chronométreur</label><input id="chname" maxlength="80" placeholder="Ex. Breizh Chrono"><label for="churl">Site internet (facultatif)</label><input id="churl" type="url" placeholder="https://..."><label for="chlogo">Importer son logo (PNG, JPG ou WebP)</label><input id="chlogo" type="file" accept="image/png,image/jpeg,image/webp"><p class="meta">Le logo est enregistré dans ce navigateur avec les données du site. Pour un autre appareil, utilise Exporter/Restaurer.</p><p class="msg" id="chmsg" role="alert"></p><button class="btn" data-act="addchrono">Ajouter le chronométreur</button>';
  else h+='<p class="meta">Les nouvelles fiches seront ajoutées par l’administration après accord du chronométreur.</p>';
  return h;
}
function topInfoHTML(st){
  var html='<div class="topcount" hidden aria-hidden="true"></div>';
  if(authUser)html+='<a href="boutique.html" class="elocoins-wallet" title="Ouvrir la boutique ELOCOINS" aria-label="Ouvrir la boutique ELOCOINS" style="text-decoration:none;cursor:pointer"><img src="data:image/png;base64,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" alt="Pièce ELOCOINS"><strong>'+Number(elocoinsBalance||0).toLocaleString("fr-FR")+'</strong><span>ELOCOINS</span></a>';
  if(authUser){
    var runner=linkedRunner?S.runners.filter(function(r){return r.id===linkedRunner})[0]:null;
    html+='<div class="top-account-group">';
    if(runner){
      var personalHeaderState=computeProfile(runner.id,"all");
      var b=board(personalHeaderState,"X"),item=b.ranked.concat(b.prov).filter(function(x){return x.r.id===runner.id})[0];
      var rank=b.ranked.findIndex(function(x){return x.r.id===runner.id})+1;
      var personalHeader=personalHeaderState[runner.id+"|X"]||(item&&item.p);
      var sexInfo=sexRankInfo(personalHeaderState,runner.id),catInfo=categoryRankInfo(personalHeaderState,runner.id);
      var headerPhoto=avatarMap[runner.id]||'';html+='<div class="top-account-summary"><div class="top-account-identity"><span class="top-account-frame-wrap">'+(headerPhoto&&/^https:\/\//i.test(headerPhoto)?'<img class="top-account-avatar" src="'+esc(headerPhoto)+'" alt="Photo de '+esc(runner.name)+'">':'<span class="top-account-avatar top-account-avatar-fallback">'+esc(runnerInitials(runner.name))+'</span>')+'</span><div class="top-account-identity-text"><span class="top-account-kicker">COMPTE CONNECTÉ</span><strong>'+esc(runner.name)+'</strong></div></div>';
      if(item)html+='<span class="top-account-elo"><span class="top-account-rank-label">CLASSEMENT GÉNÉRAL</span><strong class="top-account-rank-value">'+(rank>0?rank.toLocaleString('fr-FR')+'e / '+b.ranked.length.toLocaleString('fr-FR'):'PROVISOIRE')+'</strong></span>';
      if(sexInfo)html+='<span class="top-account-category top-account-sex">'+(sexInfo.sex==='F'?'Femmes':'Hommes')+' : <strong>'+(sexInfo.rank?sexInfo.rank+'e':'non classé')+'</strong> / '+sexInfo.total+'</span>';
      if(catInfo)html+='<div class="top-account-category-row"><span class="top-account-category top-account-age">'+esc(catInfo.category)+' · '+(catInfo.sex==='F'?'Femmes':'Hommes')+' : <strong>'+(catInfo.rank?catInfo.rank+'e':'non classé')+'</strong> / '+catInfo.total+'</span>'+(personalHeader?'<span class="top-account-elo-points"><strong>'+formatElo(personalHeader.elo)+'</strong> pts ELO</span>':'')+'</div>';
      else if(personalHeader)html+='<span class="top-account-elo-points"><strong>'+formatElo(personalHeader.elo)+'</strong> pts ELO</span>';
      html+='</div><button class="top-account-profile" data-act="view" data-v="me">Mon profil</button>';
    }else{
      html+='<div class="top-account-summary"><span class="top-account-kicker">COMPTE CONNECTÉ</span><strong>'+(linkedRunner?'Profil coureur rattaché':esc(authUser.email||'Compte ELO COURSE'))+'</strong><span>'+(linkedRunner?'Ton profil ELO et son classement seront chargés à son ouverture.':(pendingRunner?'Demande de rattachement coureur en attente de validation.':'Accès organisateur disponible.'))+'</span></div>';
      if(linkedRunner)html+='<button class="top-account-profile" data-act="view" data-v="me">Mon profil</button>';
    }
    html+='<button class="top-account-organizer" data-act="view" data-v="organizer">ESPACE ORGANISATEUR</button><button class="toplogin" data-act="runner_logout">DÉCONNEXION</button></div>';
  }else{
    html+='<div class="top-account-group"><button class="top-account-login" data-act="toggleAccountPanel" data-v="login">CONNEXION COUREUR</button><button class="top-account-organizer" data-act="view" data-v="organizer">CONNEXION ORGANISATEUR</button><button class="toplogin" data-act="toggleAccountPanel" data-v="signup">CRÉER UN COMPTE COUREUR</button></div>';
  }
  return html;
}
async function loadPendingAccounts(force){
  var el=document.getElementById('pendingaccounts');if(!S.admin)return;
  if(pendingAccountsLoading)return;
  if(pendingAccountsLoaded&&!force){if(el&&pendingAccountsHtml)el.innerHTML=pendingAccountsHtml;return;}
  pendingAccountsLoading=true;
  try{var q=await sb.rpc('elo_pending_runner_accounts',{});if(q.error)throw q.error;
    var by={};S.runners.forEach(function(r){by[r.id]=r.name});var rows=q.data||[];
    var reportQ=await sb.from('runner_comment_reports').select('id,comment_id,reporter_runner_id,reason,created_at').order('created_at',{ascending:false}).limit(50);var reportHtml=reportQ.data&&reportQ.data.length?'<h4>Commentaires signalés ('+reportQ.data.length+')</h4>'+reportQ.data.map(function(rp){return '<div style="border-top:1px solid var(--line);padding:8px 0"><p>'+esc(rp.reason)+'</p><div class="meta">Signalement : '+esc(rp.reporter_runner_id)+'</div><button class="ghost" data-act="deletecomment" data-v="'+esc(rp.comment_id)+'">Supprimer le commentaire</button></div>'}).join(''):'';pendingAccountsHtml='<strong>Demandes de rattachement ('+rows.length+')</strong>'+(rows.length?rows.map(function(x){return '<div style="border-top:1px solid var(--line);padding:8px 0"><b>'+esc(by[x.runner_id]||'Profil introuvable')+'</b><div class="meta">'+esc(x.user_id)+' · '+new Date(x.requested_at).toLocaleDateString('fr-FR')+'</div><button class="btn" data-act="approveaccount" data-v="'+esc(x.user_id)+'" data-runner="'+esc(x.runner_id)+'">Approuver</button> <button class="ghost" data-act="rejectaccount" data-v="'+esc(x.user_id)+'">Refuser</button></div>'}).join(''):'<p class="meta">Aucune demande en attente.</p>')+reportHtml;pendingAccountsLoaded=true;var currentPendingBox=document.getElementById('pendingaccounts');if(currentPendingBox)currentPendingBox.innerHTML=pendingAccountsHtml;
  }catch(e){pendingAccountsHtml='<p class="meta">Impossible de charger les demandes : '+esc(e&&e.message?e.message:'Erreur inconnue')+'. Les autres fonctions d’administration restent disponibles.</p>';pendingAccountsLoaded=true;if(el)el.innerHTML=pendingAccountsHtml;}finally{pendingAccountsLoading=false;}
}
function openUpcomingSiteModal(url,title){
  if(!/^https:\/\//i.test(String(url||"")))return;
  var old=document.getElementById("upcoming-site-modal");if(old)old.remove();
  var overlay=document.createElement("div");overlay.id="upcoming-site-modal";
  overlay.style.cssText="position:fixed;inset:0;z-index:100500;background:rgba(2,8,18,.88);display:flex;align-items:center;justify-content:center;padding:clamp(8px,2vw,24px);";
  var panel=document.createElement("section");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label",title||"Page de la course");
  panel.style.cssText="width:min(1200px,100%);height:min(92vh,900px);background:#0f172a;color:#f8fafc;border:1px solid rgba(148,163,184,.35);border-radius:16px;box-shadow:0 24px 80px rgba(0,0,0,.55);display:flex;flex-direction:column;overflow:hidden;";
  var head=document.createElement("div");head.style.cssText="display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid rgba(148,163,184,.25);";
  var label=document.createElement("strong");label.textContent=title||"Page de la course";label.style.cssText="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
  var external=document.createElement("a");external.href=url;external.target="_blank";external.rel="noopener noreferrer";external.textContent="Ouvrir dans un nouvel onglet";external.style.cssText="color:#93c5fd;font-size:13px;text-decoration:underline;";
  var close=document.createElement("button");close.type="button";close.textContent="✕ Fermer";close.setAttribute("aria-label","Fermer et revenir à ELO COURSE");close.style.cssText="border:0;border-radius:9px;padding:9px 12px;background:#2563eb;color:white;font-weight:700;cursor:pointer;";
  function closeModal(){overlay.remove();document.removeEventListener("keydown",onKey);document.body.style.overflow="";}
  function onKey(ev){if(ev.key==="Escape")closeModal();}
  close.addEventListener("click",closeModal);
  head.append(label,external,close);
  var note=document.createElement("div");note.textContent="La page s’affiche ici si le site de l’organisateur autorise l’intégration. Sinon, utilise « Ouvrir dans un nouvel onglet ».";note.style.cssText="padding:7px 14px;font-size:12px;color:#cbd5e1;background:#172338;";
  var frame=document.createElement("iframe");frame.src=url;frame.title=title||"Page de la course";frame.referrerPolicy="strict-origin-when-cross-origin";frame.style.cssText="width:100%;height:100%;flex:1;border:0;background:white;";
  panel.append(head,note,frame);overlay.appendChild(panel);
  overlay.addEventListener("click",function(ev){if(ev.target===overlay)closeModal();});
  document.body.appendChild(overlay);document.body.style.overflow="hidden";document.addEventListener("keydown",onKey);close.focus();
}
document.addEventListener("click",function(ev){
  var link=ev.target&&ev.target.closest?ev.target.closest("a[data-upcoming-embed=\"1\"]"):null;
  if(!link)return;
  ev.preventDefault();ev.stopPropagation();
  openUpcomingSiteModal(link.href,link.closest(".upcoming-card")&&link.closest(".upcoming-card").querySelector("h3")?link.closest(".upcoming-card").querySelector("h3").textContent:"Page de la course");
},true);

// Met à jour l'agenda si la page reste ouverte au passage à un nouveau jour.
var upcomingAgendaDay=localDayKey();
setInterval(function(){var currentDay=localDayKey();if(currentDay!==upcomingAgendaDay){upcomingAgendaDay=currentDay;if(S.view==='upcoming')render();}},60000);

async function loadUpcomingCourses(){
  try{
    var results=await Promise.all([
      sb.from('elo_upcoming_courses').select('*').eq('is_published',true).order('race_date',{ascending:true}),
      sb.from('elo_editorial_upcoming_courses').select('*').eq('is_published',true).order('race_date',{ascending:true})
    ]);
    if(results[0].error)throw results[0].error;
    if(results[1].error)throw results[1].error;
    var organizerItems=results[0].data||[];
    var editorialItems=(results[1].data||[]).map(function(c){return Object.assign({},c,{is_editorial:true});});
    // Déduplique les annonces issues des deux calendriers sans toucher aux données en base.
    // Une même épreuve peut avoir plusieurs distances : elles sont regroupées sur une seule fiche.
    var mergedByEvent={};
    organizerItems.concat(editorialItems).forEach(function(c){
      function keyPart(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}
      var key=[c.race_date||'',keyPart(c.department),keyPart(c.location||c.city||c.commune),keyPart(c.race_name)].join('|');
      if(!mergedByEvent[key]){mergedByEvent[key]=Object.assign({},c);return;}
      var current=mergedByEvent[key],incoming=c;
      // Priorité à une page d'inscription réelle, puis à l'annonce organisateur.
      function score(x){return (x.registration_url&&/^https:\/\//i.test(x.registration_url)?100:0)+(!x.is_editorial?10:0)+(x.poster_url?3:0)+(x.description?1:0);}
      var primary=score(incoming)>score(current)?incoming:current,secondary=primary===incoming?current:incoming;
      var combined=Object.assign({},secondary,primary);
      ['registration_url','source_url','poster_url','organization_name','description','distance','location','city','commune'].forEach(function(field){
        if(!combined[field])combined[field]=secondary[field]||primary[field]||null;
      });
      var distances=[current.distance,incoming.distance].filter(Boolean).map(function(v){return String(v).trim();}).filter(function(v,i,a){return a.indexOf(v)===i;});
      if(distances.length)combined.distance=distances.join(' · ');
      mergedByEvent[key]=combined;
    });
    upcomingCourses=Object.keys(mergedByEvent).map(function(k){return mergedByEvent[k];}).sort(function(a,b){return String(a.race_date||'').localeCompare(String(b.race_date||''));});
    if(S.view==='upcoming')render();
  }catch(e){
    console.warn('Courses à venir non chargées :',e.message);
    if(S.view==='upcoming'){upcomingCourses=[];render();}
  }
}

function testPreviewHTML(){
  if(S.testPreview==='runner')return '<div class="card"><button class="ghost" data-act="closeTestPreview">← Retour</button><h2>🏃 Espace coureur — aperçu de test</h2><p class="meta">Données fictives locales uniquement : rien n’est ajouté au classement ELO.</p><div class="pf-hero"><div class="pf-avatar">MC</div><div class="pf-id"><div class="pf-name">Coureur Démonstration</div><div class="pf-badges"><span class="pf-badge">M3</span><span class="pf-badge">Homme</span></div><div class="pf-sub">Profil de démonstration</div></div></div><p><strong>« Toujours plus loin ! »</strong></p><div class="pf-quick"><div class="pf-q"><b>12</b><span>Courses</span></div><div class="pf-q"><b>2</b><span>Podiums</span></div><div class="pf-q"><b>1542</b><span>ELO</span></div><div class="pf-q"><b>+42</b><span>Progression</span></div></div><h3>Présentation personnalisable</h3><p>Club, ville, photo, phrase personnelle, présentation, objectif, course préférée, records et lien Strava. Les rubriques vides restent masquées.</p><h3>Historique</h3><div class="pf-race"><div><strong>Course de démonstration</strong><div class="meta">Semi-marathon · 18 octobre 2026</div></div><strong>1:44:22</strong></div></div>';
  if(S.testPreview==='organizer')return '<div class="card"><button class="ghost" data-act="closeTestPreview">← Retour</button><h2>🏁 Espace organisateur — aperçu de test</h2><p class="meta">Bac à sable local : aucune annonce réelle ne sera publiée.</p><label>Nom de l’association</label><input id="testorgname" value="Association Démonstration"><label>Nom de la course</label><input id="testorgrace" value="Les Foulées de Démonstration"><label>Date</label><input id="testorgdate" type="date" value="2027-05-16"><label>Département</label><select id="testorgdept"><option>Loire-Atlantique</option><option>Maine-et-Loire</option><option>Mayenne</option><option>Sarthe</option><option>Vendée</option></select><label>Distance</label><input id="testorgdist" value="10 km"><label>Lien d’inscription</label><input id="testorglink" type="url" placeholder="https://…"><label>Présentation</label><textarea id="testorgdesc" rows="3" placeholder="Présentez votre événement…"></textarea><button class="btn" data-act="testOrganizerPublish">Simuler la publication</button><p class="msg" id="testorgmsg">Aperçu uniquement : aucune donnée ne sera envoyée au serveur.</p></div>';
  return '';
}
function siteDataRequired(view){return ["rank","races","me","ghost","chrono","live"].indexOf(view)>=0||(view==="newsadmin"&&S.admin);}
async function ensureSiteDataLoaded(){
  if(siteDataLoaded)return true;
  if(siteDataLoading)return siteDataLoading;
  siteDataError=null;
  siteDataLoading=(async function(){
    var q=await sb.from("site_data").select("data,updated_at").eq("id",1).maybeSingle();
    if(q.error)throw q.error;
    if(!q.data||!q.data.data)throw new Error("Aucune ligne de données trouvée dans site_data (id=1).");
    var d=q.data.data;
    if(!q.data.updated_at)throw new Error("Version de sauvegarde absente dans site_data.");
    if(!Array.isArray(d.runners)||!Array.isArray(d.races))throw new Error("Structure site_data inattendue : les tableaux runners et races sont absents ou invalides.");
    var extra={};Object.keys(d).forEach(function(k){if(["runners","races","chronos","likes","liked","trash"].indexOf(k)===-1)extra[k]=d[k];});
    var exclusionsQuery=await sb.from("runner_result_exclusions").select("runner_id,race_id");
    if(exclusionsQuery.error)throw exclusionsQuery.error;
    siteDataRevision=q.data.updated_at;siteDataExtra=extra;
    S.runners=d.runners;S.races=d.races;S.chronos=Array.isArray(d.chronos)?d.chronos:[];S.likes=d.likes||{};S.liked=d.liked||{};S.trash=Array.isArray(d.trash)?d.trash:[];
    profileResultExclusions=Array.isArray(exclusionsQuery.data)?exclusionsQuery.data:[];profileExclusionsLoaded=true;
    remoteReady=true;siteDataLoaded=true;
    try{localStorage.removeItem(KEY)}catch(ignoreLegacyCache){}
    invalidateEloCache();reconcileStoredRankFilters();refreshSeoRankCache();
    return true;
  })().catch(function(error){siteDataError=error;remoteReady=false;throw error;}).finally(function(){siteDataLoading=null;});
  return siteDataLoading;
}

function render(){window.ELO_ADMIN_MODE=!!S.admin;document.body.classList.toggle("elo-profile-view",S.view==="me"||(S.view==="rank"&&!!S.publicProfile));setTimeout(arrows,30);
   if(siteDataRequired(S.view)&&!siteDataLoaded){
     var waitingHost=document.getElementById("v-"+S.view);
     if(waitingHost)waitingHost.innerHTML=siteDataError?'<p class="msg" role="alert">Les données de cette rubrique n’ont pas pu être chargées : '+esc(siteDataError.message||"erreur inconnue")+'. Recharge la page pour réessayer.</p>':'<p class="empty">Chargement des données ELO COURSE…</p>';
     ["accueil","rank","races","newsadmin","me","help","chrono","organizer","upcoming","live","ghost"].forEach(function(v){var sec=document.getElementById("v-"+v);if(sec)sec.classList.toggle("on",v===S.view);});
     var homeBackWaiting=document.getElementById("global-home-wrap");if(homeBackWaiting)homeBackWaiting.hidden=(S.view==="accueil");
     if(!siteDataError)ensureSiteDataLoaded().then(function(){render();}).catch(function(){render();});
     return;
   }
  if(S.view==="races"&&!raceCitiesLoaded&&!raceCitiesLoading)ensureRaceCitiesLoaded();
  if(S.view==="ghost"){sendGhostVirtualRaceTitles();if(eloCache.all)sendGhostRaceTitles();}
  // Le calcul ELO reste partagé, mais seule la rubrique visible est reconstruite.
  var needsStats=S.view==="rank"||S.view==="me";
  var st=needsStats?compute(undefined,S.rankClass||"all"):(eloCache[String(S.rankClass||"all")]||ALL||{});if(needsStats)ALL=st;
  var top=document.getElementById("topinfo");if(top)top.innerHTML=topInfoHTML(st);var pop=document.getElementById("accountpopover");if(pop){pop.hidden=!accountPopoverOpen;pop.innerHTML=accountPopoverOpen?accountPanelHTML():"";if(accountPopoverOpen&&accountMode==='signup'){refreshReferralUsage();var referralInput=document.getElementById('signupreferral');if(referralInput&&!referralInput.dataset.usageBound){referralInput.dataset.usageBound='1';referralInput.addEventListener('input',function(){refreshReferralUsage();});}}}
  if(S.view==="accueil")$("#v-accueil").innerHTML=accueilHTML(st);
  if(S.view==="rank"){if(S.publicProfile&&!eloCache.all){compute(undefined,"all");$("#v-rank").innerHTML='<p class="empty">Préparation du profil…</p>';}else $("#v-rank").innerHTML=S.testPreview?testPreviewHTML():(S.publicProfile?publicProfileHTML(S.publicProfile):rankHTML(st));}
  if(S.view==="races")$("#v-races").innerHTML=racesHTML();
  if(S.view==="newsadmin"){
    // Conserver le brouillon de l'administrateur lorsqu'un chargement asynchrone
    // déclenche un nouveau rendu (notamment le chargement de la liste des actualités).
    var newsDraft=null,newsEditor=document.getElementById("admin-news-editor");
    if(newsEditor){
      newsDraft={};
      ["news-original-slug","news-title","news-slug","news-date","news-dept","news-description","news-paragraphs","news-image","news-sources"].forEach(function(id){
        var field=document.getElementById(id);if(field)newsDraft[id]=field.value;
      });
      var publishedField=document.getElementById("news-published");
      if(publishedField)newsDraft["news-published"]=publishedField.checked;
      var statusField=document.getElementById("news-admin-status");
      if(statusField)newsDraft["news-admin-status"]=statusField.textContent;
      var formTitle=document.getElementById("news-form-title");
      if(formTitle)newsDraft["news-form-title"]=formTitle.textContent;
    }
    $("#v-newsadmin").innerHTML='<div class="courses-head"><div class="gem-eyebrow">ELO COURSE · ESPACE PRIVÉ</div><h2>Administration des actualités</h2><p>Gère les articles, leurs textes, leurs photos et leur publication.</p><a class="ghost" href="/actualites">← Retour aux actualités publiques</a></div>'+(S.admin?newsAdminHTML():adminGate());
    if(newsDraft){
      Object.keys(newsDraft).forEach(function(id){
        var field=document.getElementById(id);if(!field)return;
        if(id==="news-published")field.checked=!!newsDraft[id];
        else if(id==="news-admin-status"||id==="news-form-title")field.textContent=newsDraft[id];
        else field.value=newsDraft[id];
      });
    }
  }
  else if(S.view==="me")$("#v-me").innerHTML=meHTML(st);
  else if(S.view==="help")$("#v-help").innerHTML=helpHTML();
  else if(S.view==="chrono")$("#v-chrono").innerHTML=chronoHTML();
  else if(S.view==="organizer")$("#v-organizer").innerHTML=organizerHTML();
  else if(S.view==="upcoming")$("#v-upcoming").innerHTML=upcomingHTML();
  var styleRunnerId=S.view==="me"?S.me:(S.view==="accueil"?linkedRunner:S.publicProfile);
  if(styleRunnerId&&!S.testPreview&&(S.view==="rank"||S.view==="me"||S.view==="accueil"))loadPublicRunnerStyle(styleRunnerId);
  ["accueil","rank","races","newsadmin","me","help","chrono","organizer","upcoming","live","ghost"].forEach(function(v){var sec=$("#v-"+v);if(sec)sec.classList.toggle("on",v===S.view)});
  var homeBack=document.getElementById("global-home-wrap");if(homeBack)homeBack.hidden=(S.view==="accueil");var adminNav=document.getElementById("nav-admin");if(adminNav)adminNav.hidden=!S.admin;var adminEntry=document.getElementById("admin-entry");if(adminEntry){var canEnterAdmin=!!(authUser&&authUser.id===ADMIN_AUTH_USER_ID&&linkedRunner);adminEntry.hidden=!canEnterAdmin;adminEntry.textContent=S.admin?"Mode visiteur":"Espace administrateur";adminEntry.setAttribute("aria-label",adminEntry.textContent);}
  document.querySelectorAll(".nav button").forEach(function(b){b.setAttribute("aria-current",b.dataset.v===S.view?"true":"false")});
  var activeProfile=S.publicProfile||(S.view==="me"?S.me:null);if(activeProfile)loadSocial(activeProfile);if(S.admin&&(S.view==="races"||S.view==="newsadmin")&&!editorialNewsAdminLoading&&!editorialNewsAdminCache.length){editorialNewsAdminLoading=true;fetch("/api/editorial-news").then(function(r){if(!r.ok)throw new Error("Chargement des articles impossible");return r.json();}).then(function(items){editorialNewsAdminCache=Array.isArray(items)?items:[];render();}).catch(function(err){console.warn(err);}).finally(function(){editorialNewsAdminLoading=false;});}if(S.admin&&S.view==="races"){var pendingBox=document.getElementById("pendingaccounts");if(pendingBox&&pendingAccountsLoaded&&pendingAccountsHtml)pendingBox.innerHTML=pendingAccountsHtml;else if(!pendingAccountsLoaded)loadPendingAccounts();}
}
function demo(){
  var names=["Le Goff Gwenaël","Rault Maëlle","Cottin Yann","Hamon Soazig","Pichon Erwan","Brard Lucie","Morel Tanguy","Gaudin Nolwenn"],base=[4700,4950,5100,5300,5450,5600,5750,6000],seed=7;
  function rnd(){seed=(seed*1103515245+12345)%2147483648;return seed/2147483648}
  var D=names.map(function(n,i){return{demo:true,id:uid(),name:n,sex:"HFHFHFHF"[i],cat:["SE","SE","M1","M1","M2","SE","M2","M1"][i]}});S.runners=S.runners.concat(D);S.me=D[3].id;
  var cs=[["Semi de Laval","Semi-marathon","2026-05-10"],["Courir à Meslay","Semi-marathon","2026-10-18"],["Semi de Sablé","Semi-marathon","2026-09-06"],["Semi de Vannes","Semi-marathon","2026-03-22"]];
  cs.sort(function(a,b){return a[2]<b[2]?-1:1}).forEach(function(c){
    S.races.push({demo:true,id:uid(),name:c[0]+" (exemple)",dist:c[1],date:c[2],results:D.map(function(r,i){return{id:r.id,time:base[i]*(1+(rnd()-.5)*.12)}}).sort(function(a,b){return a.time-b.time})});
  });
}
function parseRaceScoreOld(txt){
  var out=[],seen={},lines=txt.split(/\r?\n/);
  function clean(s){return (s||'').replace(/<[^>]*>/g,'').replace(/\*\*/g,'').replace(/🕒|🏆|⚡/g,'').trim()}
  function parseTime(s){
    s=clean(s).replace(/,/g,'.');
    var m=s.match(/(?:\b(\d+)\s*h\s*)?(\d{1,2}):(\d{2})(?::(\d{2}))?/i);
    if(!m)return 0;
    if(m[1]!==undefined)return Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
    if(m[4]!==undefined)return Number(m[2])*3600+Number(m[3])*60+Number(m[4]);
    return Number(m[2])*60+Number(m[3]);
  }
  lines.forEach(function(line){
    if(line.indexOf('|')<0)return;
    // Markdown tables have an empty first cell because each row starts with "|".
    var cells=line.trim().split('|').map(function(x){return x.trim()});
    while(cells.length&&cells[0]==='')cells.shift();
    while(cells.length&&cells[cells.length-1]==='')cells.pop();
    if(cells.length<4||/^:?-{2,}:?$/.test(cells[0]||''))return;
    var rankText=clean(cells[0]||''),rm=rankText.match(/\d+/);if(!rm)return;
    var nameCell=cells[1]||'',name='';
    // RaceScore's markdown link title contains the full name, unlike the visible surname cell.
    var title=nameCell.match(/"Voir la fiche de ([^"]+)"/i);
    if(title)name=title[1].trim();
    if(!name){var link=nameCell.match(/\]\(https?:\/\/racescore\.fr\/athletes\/([^\s)]+)/i);if(link){var slug=link[1].split(/[?" ]/)[0];name=slug.replace(/-[a-f0-9]{6,}$/i,'').replace(/-/g,' ');}}
    if(!name)name=clean(nameCell);
    var time=0;
    // Find the time wherever it sits; some copied tables include a blank Prénom cell.
    for(var i=2;i<cells.length;i++){var candidate=parseTime(cells[i]);if(candidate){time=candidate;break;}}
    if(!time||!name||/^(nom|prénom|prenom)$/i.test(name)||/^(pos\.?|vitesse|action)$/i.test(name))return;
    name=name.replace(/\s+/g,' ').trim();
    var key=(name+'|'+time).toLowerCase();if(seen[key])return;seen[key]=1;
    out.push({rk:Number(rm[0]),name:name,sex:'',cat:'',time:time});
  });
  return out;
}

function parseRaceScoreLines(txt){
  txt=String(txt||"");
  if(!(/🕒|⚡|C.est moi/i.test(txt)||/Pos\.?\s+Nom\s+Pr[ée]nom/i.test(txt)))return [];
  function tsec(s){var m=s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);if(m)return m[3]!==undefined?(+m[1])*3600+(+m[2])*60+(+m[3]):(+m[1])*60+(+m[2]);m=s.match(/^(\d+)\s*h\s*(\d{1,2})(?:\s*['’:]?\s*(\d{2}))?$/i);return m?(+m[1])*3600+(+m[2])*60+(+(m[3]||0)):0}
  var L=txt.replace(/\r/g,"\n").split("\n").map(function(l){return l.replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu,"").trim()}),out=[],seen={};
  for(var i=0;i<L.length;i++){
    if(!/^\d{1,5}$/.test(L[i]))continue;
    var rk=Number(L[i]),j=i+1;
    while(j<L.length&&!L[j])j++;
    if(j>=L.length)break;
    var cells=L[j].split("\t").map(function(x){return x.trim()}).filter(Boolean);
    if(!cells.length||/^\d/.test(cells[0])||!/[A-Za-zÀ-ÿ]/.test(cells[0]))continue;
    var name=cells.slice(0,2).join(" ").replace(/\s+/g," ").trim(),t=0,k=j+1;
    for(;k<L.length&&k<j+8;k++){
      if(/^\d{1,5}$/.test(L[k]))break;
      var m=L[k].match(/^(\d{1,2}:\d{2}(?::\d{2})?|\d+\s*h\s*\d{1,2}(?:\s*['’:]?\s*\d{2})?)$/i);
      if(m){t=tsec(m[1]);break}
    }
    if(!t)continue;
    var key=rk+"|"+name.toLowerCase()+"|"+t;if(seen[key])continue;seen[key]=1;
    out.push({rk:rk,name:name,sex:"",cat:"",time:t});
    i=k;
  }
  return out;
}
function parseRaceScore(txt){var o=parseRaceScoreOld(txt);return o.length?o:parseRaceScoreLines(txt)}
function parseCholet(txt){
  // Accepte le copier-coller TSV (y compris les cellules vides) et les tableaux Markdown.
  // Une ligne = un coureur : ne jamais supprimer les cellules vides, notamment le club.
  var source=String(txt||'').replace(/\r/g,'\n').normalize('NFC');
  function cleanCell(value){
    var s=String(value==null?'':value).trim();
    s=s.replace(/\[\*\*(.*?)\*\*\]\([^)]*\)/g,'$1').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1');
    s=s.replace(/\*\*/g,'').replace(/__([^_]+)__/g,'$1').replace(/<[^>]*>/g,'');
    s=s.replace(/&#x([0-9a-f]+);/gi,function(_,n){return String.fromCodePoint(parseInt(n,16))})
       .replace(/&#([0-9]+);/g,function(_,n){return String.fromCodePoint(parseInt(n,10))})
       .replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'");
    return s.replace(/\s+/g,' ').trim();
  }
  function integer(v){return /^\d{1,5}$/.test(String(v||'').trim())}
  function timeSeconds(v){
    var m=String(v||'').match(/^(\d{1,2})h(\d{2})['’](\d{2})$/i);
    if(m)return Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
    m=String(v||'').match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if(m)return Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
    m=String(v||'').match(/^(\d{1,2}):(\d{2})$/);
    if(m)return Number(m[1])*60+Number(m[2]);
    return 0;
  }
  // TimePulse : tableau CLT / DOS / ATHLETE / SEXE / CAT / TEMPS / TEMPS RÉEL / MOY / CLT SEXE / CLT CAT.
  // La nationalité est parfois accolée au nom dans le texte extrait (ex. FRAHADOUT Mousaab).
  var timePulseOut=[],timePulseSeen={};
  source.split(/\n+/).forEach(function(line){
    if(!line.trim())return;
    var raw=line.indexOf('|')>=0?line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|'):line.indexOf('\t')>=0?line.split('\t'):null;
    if(!raw)return;
    var cells=raw.map(cleanCell);
    while(cells.length&&!cells[0])cells.shift();
    while(cells.length&&!cells[cells.length-1])cells.pop();
    if(cells.length<10||!integer(cells[0])||!integer(cells[1]))return;
    if(!/^[MF]$/i.test(cells[3]||'')||!/^(?:(?:SE|ES|JU|CA|MI|BE|PO)[MFH]?|M\d{1,2}[MFH]?)$/i.test(cells[4]||''))return;
    var officialSeconds=timeSeconds(cells[5]),netSeconds=timeSeconds(cells[6]);
    if(!officialSeconds)return;
    var athlete=String(cells[2]||'').replace(/^Image:\s*/i,'').trim();
    var nationality='';
    var natMatch=/^([A-Z]{3})(?=[A-ZÀ-ÖØ-Þ])/i.exec(athlete);
    if(natMatch){nationality=natMatch[1].toUpperCase();athlete=athlete.slice(3).trim();}
    var clubPattern=/\s+(?=(?:S\/L\s|ENTENTE\s|ATHLETISME\s|ATHLETIC\s|SCO\s|SEVRE\s|CPB\s|NANTES\s+EC\b|LA\s+ROCHE\s|RUN\s+AND\s|US\s|AC\s|ASPTT\s|ASPPT\s|BEAUPRÉAU\s|BEAUPREAU\s|CHOLET\s|UPAC\s|FIBRE\s|ASEC\s|STADE\s|MONTREUIL\s|VAL\s+D\s|TA\s+RENNES\b|A\.B\.V\.|ATHLETISME\s+SAINT\s|TRIATHLON\b|RETZ\s|BOCAGE\s))/i;
    var clubAt=athlete.search(clubPattern);
    var name=clubAt>=0?athlete.slice(0,clubAt).trim():athlete;
    var club=clubAt>=0?athlete.slice(clubAt).trim():'';
    if(!name)return;
    var cat=cells[4].toUpperCase().replace(/^(SE|ES|JU|CA|MI|BE|PO)[MFH]$/,'$1').replace(/^(M\d{1,2})[MFH]$/,'$1');
    // La cellule vide après TEMPS RÉEL est présente dans le tableau natif,
    // mais peut disparaître selon le format de copier-coller.
    var hasBlankColumn=cells[7]==='';
    var speedIndex=hasBlankColumn?8:7;
    var sexRankIndex=hasBlankColumn?9:8;
    var categoryRankIndex=hasBlankColumn?10:9;
    var key=cells[0]+'|'+cells[1]+'|'+name.toLocaleLowerCase('fr')+'|'+officialSeconds;
    if(timePulseSeen[key])return;
    timePulseSeen[key]=1;
    timePulseOut.push({rk:Number(cells[0]),bib:String(cells[1]),nationality:nationality||'FRA',name:name,club:club,sex:cells[3].toUpperCase()==='F'?'F':'H',cat:cat,time:officialSeconds,officialTime:cells[5],netTime:netSeconds,netTimeRaw:cells[6]||'',speed:cells[speedIndex]||'',rankSex:cells[sexRankIndex]||'',categoryRank:cells[categoryRankIndex]||'',sourceFormat:'TimePulse'});
  });
  if(timePulseOut.length)return timePulseOut;
  // TimePulse Archives : format à 9 colonnes (CLT, DOS, ATHLÈTE, CLUB, SEXE, CAT., TEMPS, TEMPS RÉEL, MOY.).
  var archiveOut=[],archiveSeen={};
  source.split(/\n+/).forEach(function(line){
    if(!line.trim())return;
    var raw=line.indexOf('|')>=0?line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|'):line.indexOf('\t')>=0?line.split('\t'):null;
    if(!raw)return;
    var cells=raw.map(cleanCell);
    while(cells.length&&!cells[0])cells.shift();
    while(cells.length&&!cells[cells.length-1])cells.pop();
    if(cells.length!==9||!integer(cells[0])||!integer(cells[1]))return;
    if(!/^[MF]$/i.test(cells[4]||'')||!/^(?:(?:SE|ES|JU|CA|MI|BE|PO)[MFH]?|M\d{1,2}[MFH]?)$/i.test(cells[5]||''))return;
    var officialSeconds=timeSeconds(cells[6]),netSeconds=timeSeconds(cells[7]);
    if(!officialSeconds)return;
    var name=String(cells[2]||'').trim(),club=String(cells[3]||'').trim();
    if(!name)return;
    if(club==='—'||club==='-')club='';
    var cat=cells[5].toUpperCase().replace(/^(SE|ES|JU|CA|MI|BE|PO)[MFH]$/,'$1').replace(/^(M\d{1,2})[MFH]$/,'$1');
    var key=cells[0]+'|'+cells[1]+'|'+name.toLocaleLowerCase('fr')+'|'+officialSeconds;
    if(archiveSeen[key])return;
    archiveSeen[key]=1;
    archiveOut.push({rk:Number(cells[0]),bib:String(cells[1]),nationality:'FRA',name:name,club:club,sex:cells[4].toUpperCase()==='F'?'F':'H',cat:cat,time:officialSeconds,officialTime:cells[6],netTime:netSeconds,netTimeRaw:cells[7]||'',speed:cells[8]||'',rankSex:'',categoryRank:'',sourceFormat:'TimePulseArchive'});
  });
  if(archiveOut.length)return archiveOut;
  var out=[],seen={};
  source.split(/\n+/).forEach(function(line){
    if(!line.trim())return;
    var raw;
    if(line.indexOf('|')>=0){
      raw=line.trim().replace(/^\|/,'').replace(/\|$/,'').split('|');
      if(raw.every(function(v){return /^\s*:?-{2,}:?\s*$/.test(v)}))return;
    }else if(line.indexOf('\t')>=0)raw=line.split('\t');
    else return;
    var cells=raw.map(cleanCell);
    // Retire les colonnes vides de bordure Markdown, mais conserve les vides internes.
    while(cells.length&&!cells[0])cells.shift();
    while(cells.length&&!cells[cells.length-1])cells.pop();
    if(cells.length<8||!integer(cells[0])||!integer(cells[1])||!/^[A-Z]{3}$/i.test(cells[2]||''))return;
    var rk=Number(cells[0]),bib=cells[1],nationality=cells[2].toUpperCase(),name=cells[3]||'';
    if(!name||integer(name))return;
    var sexAt=-1;
    for(var j=4;j<Math.min(cells.length,8);j++){if(/^[MF]$/i.test(cells[j])){sexAt=j;break;}}
    if(sexAt<0)return;
    var sex=cells[sexAt].toUpperCase(),cat=cells[sexAt+1]||'';
    if(!/^(?:(?:SE|ES|JU|CA|MI|BE|PO)[MFH]?|M\d{1,2}[MFH]?)$/i.test(cat))return;
    var times=[],timeIndexes=[];
    for(var k=sexAt+2;k<cells.length;k++){
      var sec=timeSeconds(cells[k]);
      if(sec){times.push({seconds:sec,raw:cells[k],index:k});timeIndexes.push(k);if(times.length===2)break;}
    }
    if(!times.length)return;
    var club=cells.slice(4,sexAt).filter(Boolean).join(' ').trim();
    var canonicalCat=cat.toUpperCase().replace(/^(SE|ES|JU|CA|MI|BE|PO)[MFH]$/,'$1').replace(/^(M\d{1,2})[MFH]$/,'$1');
    var timeAt=times[times.length-1].index;
    var key=rk+'|'+bib+'|'+name.toLocaleLowerCase('fr')+'|'+times[0].seconds;
    if(seen[key])return;
    seen[key]=1;
    out.push({rk:rk,bib:String(bib),nationality:nationality,name:name,club:club,sex:sex==='F'?'F':'H',cat:canonicalCat,time:times[0].seconds,officialTime:times[0].raw,netTime:times.length>1?times[1].seconds:0,netTimeRaw:times.length>1?times[1].raw:'',speed:cells[timeAt+1]||'',categoryRank:cells[timeAt+3]||'',sourceFormat:'Cholet'});
  });
  // Repli pour le copier-coller Cholet restitué en texte brut, par blocs terminés par FRA.
  if(!out.length){
    var plain=source.split(/\\n+/).map(function(v){return cleanCell(v)}).filter(Boolean);
    var groups=[],current=[];
    plain.forEach(function(v){if(/^FRA$/i.test(v)){if(current.length)groups.push(current);current=[];}else current.push(v);});
    if(current.length)groups.push(current);
    groups.forEach(function(g){
      var sexAt=-1;for(var a=0;a<g.length;a++)if(/^[MF]$/i.test(g[a])){sexAt=a;break;}
      if(sexAt<2)return;
      var name=g[0]||'',club=g.slice(1,sexAt).join(' ').trim(),catAt=-1,cat='';
      for(var b=sexAt+1;b<g.length;b++){var cm=g[b].match(/\\b((?:SE|ES|JU|CA|MI|BE|PO)[MFH]?|M\\d{1,2}[MFH]?)\\b/i);if(cm){catAt=b;cat=cm[1].toUpperCase();break;}}
      if(catAt<0||!name)return;
      var allTimes=[];for(var c=catAt;c<g.length;c++){var tm=g[c].match(/\\d{1,2}h\\d{2}['’]\\d{2}/ig)||[];tm.forEach(function(v){var sec=timeSeconds(v);if(sec)allTimes.push({raw:v,seconds:sec});});}
      if(!allTimes.length)return;
      var numeric=[];for(var d=catAt;d<g.length;d++){var matches=g[d].match(/\\b\\d{1,5}\\b/g)||[];matches.forEach(function(v){numeric.push(Number(v));});}
      if(numeric.length<2)return;
      var rk=numeric[numeric.length-2],bib=numeric[numeric.length-1];if(!rk||!bib)return;
      var canonicalCat=cat.replace(/^(SE|ES|JU|CA|MI|BE|PO)[MFH]$/,'$1').replace(/^(M\\d{1,2})[MFH]$/,'$1');
      var key=rk+'|'+bib+'|'+name.toLocaleLowerCase('fr')+'|'+allTimes[0].seconds;if(seen[key])return;seen[key]=1;
      var speedMatch=g.slice(catAt).join(' ').match(/\\b\\d{1,2}\\.\\d\\b/);
      out.push({rk:rk,bib:String(bib),nationality:'FRA',name:name,club:club,sex:g[sexAt].toUpperCase()==='F'?'F':'H',cat:canonicalCat,time:allTimes[0].seconds,officialTime:allTimes[0].raw,netTime:allTimes.length>1?allTimes[1].seconds:0,netTimeRaw:allTimes.length>1?allTimes[1].raw:'',speed:speedMatch?speedMatch[0]:'',categoryRank:'',sourceFormat:'Cholet-texte'});
    });
  }
  return out;
}

function parseMamertines(txt){
  // Classements en texte brut de type "Rang Doss Nom Prénom Sexe Catégorie Club Temps".
  // Le club est facultatif et peut contenir plusieurs mots ; le temps est toujours en fin de ligne.
  var out=[],seen={},lines=String(txt||"").replace(/\r/g,"\n").split("\n");
  var category=/^(?:SEM|SEF|ESM|ESF|JUM|JUF|CAM|CAF|MIM|MIF|BEM|BEF|POM|POF|M[0-9]{1,2}[MF]?|[A-Z]{2,3})$/i;
  lines.forEach(function(line){
    line=String(line||"").replace(/\s+/g," ").trim();
    if(!line||/^(?:rang|les foul[eé]es|classement|\d+\s*)$/i.test(line))return;
    var m=/^(\d{1,4})\s+(\d{1,5})\s+(.+?),\s*(.+?)\s+([MF])\s+([A-Z0-9]{2,4})\s*(.*?)\s+(\d{1,2}:\d{2})$/i.exec(line);
    if(!m)return;
    var rk=Number(m[1]),bib=String(m[2]),last=String(m[3]||"").trim(),first=String(m[4]||"").trim(),sex=m[5].toUpperCase(),cat=m[6].toUpperCase(),club=String(m[7]||"").trim(),time=m[8];
    if(!rk||!bib||!last||!first||!category.test(cat))return;
    var tm=secs(time);if(!tm)return;
    var name=(first+" "+last).replace(/\s+/g," ").trim();
    var canonicalCat=cat.replace(/^(SE|ES|JU|CA|MI|BE|PO)[MF]$/i,"$1").replace(/^(M[0-9]{1,2})[MF]$/i,"$1");
    var key=norm(name)+"|"+tm+"|"+rk;if(seen[key])return;seen[key]=1;
    out.push({rk:rk,bib:bib,name:name,sex:sex==="F"?"F":"H",cat:canonicalCat,time:tm,club:club,city:""});
  });
  return out;
}
// Convertit les codes de catégorie avec suffixe de sexe (ex. M0F, M1H, SEF, SEM).
// Le suffixe explicite prime sur une colonne sexe séparée éventuellement absente ou erronée.
function parseCategorySex(value,sexValue){
  var raw=String(value||"").trim().toUpperCase().replace(/\s+/g,"");
  // Format catégorie + sexe + département : M3M/76, SEM/95, ESM/53.
  // Le département est extrait séparément ; il ne fait jamais partie de la catégorie.
  var department="";
  var dm=raw.match(/\/(\d{2,3})$/);
  if(dm){department=dm[1];raw=raw.slice(0,raw.lastIndexOf("/"));}
  var m=raw.match(/^(CA|JU|ES|SE|MI|BE|PO|M\d{1,2})([MFH])?$/);
  if(!m)return {cat:"",sex:normalizeSex(sexValue),department:department};
  var suffix=m[2]||"";
  return {cat:m[1],sex:suffix?(suffix==="F"?"F":"H"):normalizeSex(sexValue),department:department};
}
function parseDelimitedResults(txt,provider){
  var lines=String(txt||'').replace(/\r/g,'\n').split(/\n+/),out=[],seen={},header=null;
  function clean(v){return String(v||'').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/<img\b[^>]*>/gi,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/<[^>]*>/g,'').replace(/\*\*/g,'').replace(/`/g,'').replace(/\s+/g,' ').trim()}
  function idx(h,tests){for(var i=0;i<h.length;i++){var x=norm(h[i]).trim();if(tests.some(function(re){return re.test(x)}))return i}return -1}
  function rank(v){var x=clean(v),m=x.match(/(?:^|\D)(\d{1,5})\s*(?:er|e|è|ème)?(?:\s|$)/i);return m?Number(m[1]):0}
  function time(v){
    var x=clean(v).replace(/\s/g,'').replace(/[’‘]/g,"'");
    var m=x.match(/^(\d{1,2})h(\d{1,2})[':](\d{2})$/i);
    if(m)return Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
    m=x.match(/^(\d{1,2})h(\d{1,2})$/i);
    if(m)return Number(m[1])*3600+Number(m[2])*60;
    return /^\d{1,2}:\d{2}(?::\d{2})?$/.test(x)?secs(x):0;
  }
  function cellsOf(line){if(line.indexOf('|')>=0){var c=line.split('|').map(clean);if(c[0]==='')c.shift();if(c[c.length-1]==='')c.pop();return c}if(line.indexOf('\t')>=0)return line.split('\t').map(clean);return null}
  function category(v){return !!parseCategorySex(clean(v),"").cat}
  for(var li=0;li<lines.length;li++){
    var cells=cellsOf(lines[li]);if(!cells||cells.length<3)continue;
    var joined=norm(cells.join(' '));
    if(/(?:pos|position|rang|place|classement)/.test(joined)&&/(?:nom|prenom|coureur|athlete)/.test(joined)){header=cells;continue}
    if(cells.every(function(x){return !x||/^[-:]+$/.test(x)}))continue;
    var rk=0,ni=-1,si=-1,bi=-1,ci=-1,vi=-1,cli=-1,firstNameIdx=-1,lastNameIdx=-1;
    if(header){
      var ri=idx(header,[/\bpos/,/position/,/\brang/,/\bplace/,/classement/]);
      rk=ri>=0?rank(cells[ri]):0;
      // Ne jamais confondre « Nom du club » avec le nom du participant.
      lastNameIdx=idx(header,[/^nom$/, /^nom de famille$/, /^nom famille$/, /^surname$/, /^last name$/, /^family name$/]);
      firstNameIdx=idx(header,[/^prenom$/, /^prénom$/, /^first name$/, /^given name$/, /^forename$/]);
      if(lastNameIdx>=0&&firstNameIdx>=0){
        ni=-1;
      }else{
        lastNameIdx=-1;firstNameIdx=-1;
        ni=idx(header,[/nom.*prenom|prenom.*nom|nom.*first.*name|first.*name.*nom/,/nom.*coureur|coureur.*nom/,/^nom complet$/, /^nom et prenom$/, /^full name$/, /^runner name$/, /^coureur$/, /^athlete$/, /^runner$/, /^nom$/]);
      }
      si=idx(header,[/sexe/,/^sex$/]);
      bi=idx(header,[/dossard/,/bib/]);
      ci=idx(header,[/categorie/,/^cat$/]);
      vi=idx(header,[/^ville$/, /^commune$/, /^city$/]);
      cli=idx(header,[/club/,/equipe/,/^team$/]);
    }else{
      rk=rank(cells[0]);
      // Format normalisé ELO COURSE : Position | Nom Prénom | Club | Catégorie | Temps.
      // Sans cette détection, l'ancien index par défaut (cellule 3) prenait le club pour le nom.
      if(cells.length===5&&rk&&time(cells[4])&&category(cells[3])&&clean(cells[1])&&clean(cells[2])){
        var canonicalName=clean(cells[1]),canonicalCat=clean(cells[3]),canonicalSex='';
        var canonicalInfo=parseCategorySex(canonicalCat,"");
        if(canonicalInfo.cat){canonicalCat=canonicalInfo.cat;canonicalSex=canonicalInfo.sex;}
        var canonicalTime=time(cells[4]),canonicalKey=(canonicalName+'|'+canonicalTime).toLowerCase();
        if(!seen[canonicalKey]){seen[canonicalKey]=1;out.push({rk:rk,name:canonicalName,club:clean(cells[2]),sex:canonicalSex,cat:canonicalCat,department:canonicalInfo.department||'',time:canonicalTime,city:''});}
        continue;
      }
      ni=2;si=provider==='klikego'?4:5;ci=provider==='klikego'?5:4;vi=provider==='klikego'?ci+1:-1;
    }
    if(!rk)continue;
    // Klikego sans en-tête : FRA peut être présent ou absent avant le nom.
    if(!header&&provider==='klikego'){
      var nat=-1;for(var z=1;z<Math.min(cells.length,4);z++)if(/^[A-Z]{3}$/.test(clean(cells[z]))){nat=z;break;}
      si=-1;for(var z=(nat>=0?nat+2:1);z<Math.min(cells.length,6);z++)if(/^(F|M|H|FEMME|HOMME)$/i.test(clean(cells[z]))){si=z;break;}
      if(nat>=0)ni=nat+1;else if(si>=2)ni=si-2;
      ci=-1;if(si>=0)for(var z=si+1;z<Math.min(cells.length,si+6);z++)if(/^(CA|JU|ES|SE|M\d{1,2})$/i.test(clean(cells[z]))){ci=z;break;}vi=ci>=0?ci+1:-1;bi=si-1;
    }
    var name=ni>=0?clean(cells[ni]):'';
    if(firstNameIdx>=0&&lastNameIdx>=0)name=(clean(cells[firstNameIdx])+' '+clean(cells[lastNameIdx])).trim();
    var bib=bi>=0?clean(cells[bi]):'';if(bib&&/^\d+$/.test(bib))name=name.replace(/\s*\(\d+\)$/,'');
    if(!name||/^(nom|prénom|prenom|coureur|FRA)$/i.test(name))continue;
    var sex=si>=0?clean(cells[si]).toUpperCase():'';
    if(!/^(F|M|H|FEMME|HOMME)$/.test(sex))sex='';
    var catRaw=ci>=0?clean(cells[ci]):'';var catInfo=parseCategorySex(catRaw,sex);var cat=catInfo.cat||'SE';if(catInfo.sex)sex=catInfo.sex;
    var ti=header?idx(header,[/temps officiel/,/chrono officiel/,/^temps$/, /chrono/,/time/]): -1;
    var tm=ti>=0?time(cells[ti]):0;
    if(!tm){for(var j=0;j<cells.length;j++){var t=time(cells[j]);if(t){tm=t;break}}}
    if(!tm)continue;
    var key=(name+'|'+tm).toLowerCase();if(seen[key])continue;seen[key]=1;
    var city=vi>=0?clean(cells[vi]):'',club=cli>=0?clean(cells[cli]):'';
    out.push({rk:rk,name:name,bib:/^\d+$/.test(bib)?bib:'',sex:sex==='F'||sex==='FEMME'?'F':sex?'H':'',cat:cat,department:catInfo.department||'',time:tm,club:club,city:city});
  }
  return out;
}
function parseKlikego(txt){
  var tableRows=parseDelimitedResults(txt,"klikego");if(tableRows.length)return tableRows;
  var lines=txt.replace(/\r/g,"\n").split(/\n+/).map(function(l){return l.trim()}).filter(Boolean),out=[],seen={},pendingRank="";
  function cleanCell(v){
    return String(v||"").replace(/!\[[^\]]*\]\([^)]*\)/g,"").replace(/\[([^\]]*)\]\([^)]*\)/g,"$1").replace(/<[^>]*>/g,"").replace(/\*\*/g,"").replace(/`/g,"").replace(/\s+/g," ").trim();
  }
  function add(rk,name,sex,cat,time,city){
    name=cleanCell(name);time=cleanCell(time);
    if(!name||isAnonymousRunnerName(name)||!time||!/^(?:\d{1,2}:)?\d{1,2}:\d{2}:\d{2}$/.test(time))return;
    var key=(name+"|"+time).toLowerCase();if(seen[key])return;seen[key]=1;
    var categoryInfo=parseCategorySex(cat,sex);
    out.push({rk:Number(rk)||0,name:name,sex:categoryInfo.sex||(/^F$/i.test(cleanCell(sex))?"F":"H"),cat:categoryInfo.cat||cleanCell(cat)||"SE",time:secs(time),city:cleanCell(city||"")});
  }
  function rankFrom(v){var x=cleanCell(v);var m=x.match(/(\d+)\s*(?:er|e|è|ème)/i)||x.match(/^(\d+)$/);return m?m[1]:"";}
  // Klikego table copied as Markdown (including medal SVGs rendered as image links).
  lines.forEach(function(line){
    if(line.indexOf("|")<0)return;
    var cells=line.split("|").map(cleanCell);if(cells.length&&cells[0]==="")cells.shift();if(cells.length&&cells[cells.length-1]==="")cells.pop();
    if(cells.length<8||/^-+$/.test(cells.join("")))return;
    if(/pos\.?\s*\(?g[ée]n|nom\s*&?\s*pr[ée]nom/i.test(cells.join(" ")))return;
    var rk=rankFrom(cells[0]);if(!rk)return;
    var nat=-1;for(var n=1;n<Math.min(cells.length,4);n++)if(/^[A-Z]{3}$/.test(cleanCell(cells[n]))){nat=n;break;}
    var name=cells[nat>=0?nat+1:2]||"",sex="",cat="",times=[];
    var nameIndex=nat>=0?nat+1:2,sexIndex=-1;
    for(var sx=nameIndex+1;sx<Math.min(cells.length,nameIndex+5);sx++)if(/^[MF]$/i.test(cells[sx])){sex=cells[sx];sexIndex=sx;break;}
    // Klikego insère parfois le rang de catégorie (1er, 26e...) avant le code M3/SE.
    for(var i=sexIndex+1;i<Math.min(cells.length,sexIndex+7);i++)if(parseCategorySex(cells[i],"").cat){cat=cells[i];break;}
    var parsedCat=parseCategorySex(cat,sex);cat=parsedCat.cat||cat;if(parsedCat.sex)sex=parsedCat.sex;
    for(var j=0;j<cells.length;j++)if(/^\d{1,2}:\d{2}:\d{2}$/.test(cells[j]))times.push(cells[j]);
    var city=cat?cells[cells.indexOf(cat)+1]||"":"";if(name&&/^[MF]$/i.test(sex)&&times.length)add(rk,name,sex,cat,times[0],city);
  });
  // Klikego clipboard format where each table cell is placed on its own line.
  for(var i=0;i<lines.length;i++){
    var rk=rankFrom(lines[i]);if(!rk||!/^FRA$/i.test(cleanCell(lines[i+1]||"")))continue;
    var vals=[];for(var j=i+1;j<Math.min(i+16,lines.length);j++){
      if(rankFrom(lines[j])&&/^FRA$/i.test(cleanCell(lines[j+1]||"")))break;
      vals.push(cleanCell(lines[j]));
      if(/^\d{1,2}:\d{2}:\d{2}$/.test(vals[vals.length-1])&&vals.filter(function(x){return /^\d{1,2}:\d{2}:\d{2}$/.test(x)}).length>=2)break;
    }
    if(vals[0]&&/^FRA$/i.test(vals[0]))vals.shift();
    var name=vals[0]||"",sex="",cat="",times=[];
    for(var k=1;k<vals.length;k++){
      if(/^[MF]$/i.test(vals[k])){sex=vals[k];
        for(var z=k+1;z<Math.min(vals.length,k+5);z++)if(parseCategorySex(vals[z],"").cat){cat=vals[z];break;}
        var parsedCat=parseCategorySex(cat,sex);cat=parsedCat.cat||cat;if(parsedCat.sex)sex=parsedCat.sex;
      }
      if(/^\d{1,2}:\d{2}:\d{2}$/.test(vals[k]))times.push(vals[k]);
    }
    var city="";if(cat){var ci2=vals.indexOf(cat);if(ci2>=0)city=vals[ci2+1]||"";}if(sex&&times.length)add(rk,name,sex,cat,times[0],city);
  }
  // Existing tab-separated Klikego export: preserve empty cells.
  for(var q=0;q<lines.length;q++){
    var line=lines[q];if(line.indexOf("\t")<0)continue;
    var cells=line.split("\t").map(cleanCell);while(cells.length&&cells[0]==="")cells.shift();while(cells.length&&cells[cells.length-1]==="")cells.pop();
    var ti=-1;for(var c=cells.length-1;c>=0;c--)if(/^\d{1,2}:\d{2}:\d{2}$/.test(cells[c])){ti=c;break;}if(ti<0)continue;
    var first=rankFrom(cells[0]),rank=first||pendingRank,off=first?1:0;
    var si=-1;for(var z=off;z<cells.length;z++)if(/^[MF]$/i.test(cells[z])){si=z;break;}
    // Le nom est la cellule immédiatement avant le dossard, donc deux cellules avant le sexe.
    // Ne jamais retenir la cellule de nationalité (FRA) située juste après le rang.
    if(si>=2)add(rank,cells[si-2],cells[si],cells[si+2]||cells[si+1],cells[ti],cells[si+3]||"");
  }
  // Older Klikego list format.
  for(var j=0;j<lines.length;j++){
    var m=lines[j].match(/Sexe\s*:\s*([MFmf])\s*[-–—]\s*Cat\S*gorie\s*:\s*(\S+)/);if(!m)continue;
    var nm=cleanCell(lines[j-1]),tm="",rk=rankFrom(lines[j-2]);
    for(var k=j+1;k<Math.min(j+4,lines.length);k++)if(/^\d{1,2}:\d{2}:\d{2}$/.test(lines[k])){tm=lines[k];break;}
    add(rk,nm,m[1],m[2],tm);
  }
  return out;
}
function parseIpitos(txt){
  var out=[],seen={},lines=txt.replace(/\r/g,'\n').split(/\n+/);
  function parseTime(s){
    s=(s||'').trim();
    var m=s.match(/(\d{1,2})\s*'\s*(\d{2})\s*(?:''|″|”|\")?/);
    if(!m)return 0;
    return Number(m[1])*60+Number(m[2]);
  }
  lines.forEach(function(line){
    if(line.indexOf('\t')<0)return;
    var c=line.split('\t').map(function(x){return x.trim()});
    while(c.length&&c[0]==='')c.shift();
    if(c.length<3||!/^[0-9]+$/.test(c[0]))return;
    var rk=Number(c[0]),timeCell=c[1]||'',name=(c[2]||'').replace(/\s+/g,' ').trim();
    if(!name||/^(nom|résultat|resultat)$/i.test(name))return;
    var tm=parseTime(timeCell);
    if(!tm)return;
    var info=(c[6]||'').toUpperCase(),catMatch=info.match(/^(SEM|SEF|ESM|ESF|JUM|JUF|MAM|MAF|CAM|CAF|MIN|MIF|BEF|BEM|POM|POF|M\d{1,2}[FH]?|F\d)/);
    var sex=/F/.test((catMatch&&catMatch[1])||'')?'F':'H',cat='SE';
    if(catMatch){var code=catMatch[1],catInfo=parseCategorySex(code,sex);cat=catInfo.cat||(/^(SE|ES|JU|CA|MI|BE|PO|MA)/.exec(code)||['SE'])[0];sex=catInfo.sex||sex;}
    var key=(name+'|'+tm).toLowerCase();if(seen[key])return;seen[key]=1;
    out.push({rk:rk,name:name,sex:sex,cat:cat,time:tm});
  });
  return out;
}

function parseBreizhChrono(txt){
  var rows=parseDelimitedResults(txt,"breizh");if(rows.length)return rows;
  var out=[],lines=String(txt||'').split(/\r?\n/);
  lines.forEach(function(line){
    var cells;if(line.indexOf('|')>=0){cells=line.split('|').map(function(x){return x.replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/<[^>]*>/g,'').replace(/\*\*/g,'').trim()}).filter(function(x,i,a){return !(i===0&&x==='')&&!(i===a.length-1&&x==='')})}
    else if(line.indexOf('\t')>=0){cells=line.split('\t').map(function(x){return x.trim()})}else return;
    if(cells.length<7)return;
    var rankText=(cells[0]||'').replace(/\[[^\]]*\]\([^)]*\)/g,'').replace(/<[^>]*>/g,'').trim(),rm=rankText.match(/(\d+)/);if(!rm)return;
    var name=(cells[2]||'').replace(/\*\*/g,'').trim(),cat=(cells[4]||'').replace(/\*\*/g,'').trim(),sex=(cells[5]||'').replace(/\*\*/g,'').trim().toUpperCase(),tm=(cells[7]||cells[cells.length-1]||'').replace(/\*\*/g,'').trim();
    if(!name||/^nom[, ]/i.test(name)||!/^\d{1,2}:\d{2}(?::\d{2})?$/.test(tm)||!/[MFH]/.test(sex))return;
    out.push({rk:Number(rm[1]),name:name,sex:sex==='F'?'F':'H',cat:(cat.match(/\b(CA|JU|ES|SE|M\d{1,2})\b/i)||[])[1]||'SE',time:secs(tm)});
  });
  return out;
}
function parseKlikegoOld(txt){
  var L=txt.split(/\n/).map(function(l){return l.trim()}).filter(Boolean),out=[],cur=null;
  L.forEach(function(l){
    if(/^\d+(er|e|è|ème)$/.test(l)){cur={};return}
    if(!cur)return;
    var m;
    if(!cur.name&&!/^Sexe/.test(l)){cur.name=l.replace(/\s*\(\d+\)\s*$/,"");return}
    if((m=l.match(/Sexe\s*:\s*([MF])\s*-\s*Catégorie\s*:\s*(\S+)/))){cur.sex=m[1]==="F"?"F":"H";cur.cat=m[2];return}
    if(/^\d{1,2}:\d{2}:\d{2}$/.test(l)){cur.time=secs(l);if(cur.name)out.push(cur);cur=null}
  });
  return out;
}
function titleCase(s){return s.toLowerCase().replace(/(^|[\s'-])(\S)/g,function(m,a,b){return a+b.toUpperCase()})}
function normCity(s){return norm(String(s||"").replace(/\([^)]*\)/g," ").replace(/\b\d{5}\b/g," ")).trim()}
async function loadCitiesFor(ids){var out={};ids=Array.from(new Set(ids||[])).filter(Boolean);var batches=[];for(var i=0;i<ids.length;i+=500)batches.push(ids.slice(i,i+500));var results=await Promise.all(batches.map(async function(batch){try{return await sb.from("runner_profile_details").select("runner_id,city").in("runner_id",batch)}catch(e){return {error:e,data:[]}}}));results.forEach(function(q){if(!q.error)(q.data||[]).forEach(function(x){if(x.city)out[x.runner_id]=x.city;});});return out;}
function sameRunnerName(a,b){
  var x=norm(a).trim().split(/\s+/).filter(Boolean).sort(),y=norm(b).trim().split(/\s+/).filter(Boolean).sort();
  return x.length>=2&&x.length===y.length&&x.every(function(w,i){return w===y[i]});
}
function promotePendingProfiles(){
  if(!S.admin)return 0;
  var created=0,createdByKey={};
  S.races.forEach(function(course){
    (course.results||[]).forEach(function(item){
      if(!item.pending||!item.pendingName||isAnonymousRunnerName(item.pendingName))return;
      var matches=S.runners.filter(function(r){return !r.demo&&sameRunnerName(r.name,item.pendingName)});
      var sourceCity=normCity(item.pendingCity||'');
      if(matches.length===1){
        var knownCity=normCity(matches[0].city||'');
        if(!sourceCity||(knownCity&&sourceCity===knownCity)){item.id=matches[0].id;delete item.pending;delete item.pendingKey;delete item.pendingName;delete item.pendingCity;delete item.reason;return;}
        if(!sourceCity||!knownCity)return;
      }
      if(matches.length>1){
        var cityMatches=matches.filter(function(r){return sourceCity&&normCity(r.city||'')===sourceCity;});
        if(cityMatches.length===1){item.id=cityMatches[0].id;delete item.pending;delete item.pendingKey;delete item.pendingName;delete item.pendingCity;delete item.reason;}
        return;
      }
      var key=norm(item.pendingName)+'|'+sourceCity;
      var runner=createdByKey[key];
      if(!runner){
        runner={id:uid(),name:String(item.pendingName).replace(/\s+/g,' ').trim(),sex:'',cat:'',city:String(item.pendingCity||'').trim()};
        S.runners.push(runner);createdByKey[key]=runner;created++;
      }
      item.id=runner.id;delete item.pending;delete item.pendingKey;delete item.pendingName;delete item.pendingCity;delete item.reason;
    });
  });
  return created;
}
async function addRace(){
  var name=$("#cn").value.trim(),txt=$("#ctxt").value,dist=(($("#cdistother").value.trim())||($("#cdist").value==="Autre"?"":$("#cdist").value)).trim().replace(/\s+/g," "),date=$("#cdate").value;
  if(!name){msg.race="Donne un nom à la course.";return render2("races")}
  if(!dist){msg.race="Indique la distance exacte de la course (ex. 11 km).";return render2("races")}
  txt=txt.normalize("NFC");var ents=parseCholet(txt);if(!ents.length)ents=parseMamertines(txt);if(!ents.length)ents=parseDelimitedResults(txt,"excel");if(!ents.length)ents=parseRaceScore(txt);if(!ents.length)ents=parseBreizhChrono(txt);if(!ents.length)ents=parseKlikego(txt);if(!ents.length)ents=parseIpitos(txt);
  if(!ents.length)txt.split(/\n/).forEach(function(l){var m=l.match(/\d{1,2}:\d{2}:\d{2}|\d{1,3}:\d{2}/);if(m)ents.push({name:l,time:secs(m[0])})});
  if(!ents.length){msg.race="Aucun coureur lu dans le texte collé. Vérifie le copier-coller des résultats ; aucun classement existant n’a été modifié.";return render2("races")}
  var res=[],pendingResults=[],seen={},seenPending={},anonymousSkipped=0,unmatched=0,autoCreated=0,createdRunnerIds=[],unmatchedNames=[],ambiguousNames=[],importBatchId="batch_"+uid(),batchAdded=0;
  // Index en mémoire : une seule lecture des fiches, puis accès direct par nom normalisé.
  // Évite le double parcours résultats × coureurs qui rendait les imports de plusieurs milliers de lignes très lents.
  function runnerKey(value){return norm(value).trim().split(/\s+/).filter(Boolean).sort().join(' ')}
  var runnerIndex=Object.create(null),candidateIds=[];
  S.runners.forEach(function(rr){if(rr.demo)return;var key=runnerKey(rr.name);if(key.split(' ').filter(Boolean).length<2)return;(runnerIndex[key]||(runnerIndex[key]=[])).push(rr);});
  ents.forEach(function(en){var key=runnerKey(en.name),matches=runnerIndex[key]||[];if(matches.length)matches.forEach(function(rr){candidateIds.push(rr.id);});});
  var cityById=await loadCitiesFor(candidateIds);
  ents.forEach(function(en){
    if(isAnonymousRunnerName(en.name)){anonymousSkipped++;return;}
    // Correspondance stricte sur tous les mots, quel que soit leur ordre.
    // Si aucune fiche n'existe, on la crée à partir du résultat officiel.
    var tokens=runnerKey(en.name).split(' ').filter(Boolean),matches=tokens.length>=2?(runnerIndex[tokens.join(' ')]||[]):[];
    var r=null,sourceCity=normCity(en.city||'');
    if(matches.length===1){var knownCity=normCity(cityById[matches[0].id]||(runnerDetails[matches[0].id]||{}).city||matches[0].city||'');if(sourceCity&&knownCity&&sourceCity!==knownCity)r=null;else r=matches[0];}
    else if(matches.length>1&&sourceCity){var cityMatches=matches.filter(function(x){var c=normCity(cityById[x.id]||(runnerDetails[x.id]||{}).city||x.city||'');return c&&c===sourceCity;});if(cityMatches.length===1)r=cityMatches[0];}
    if(!r&&matches.length===0&&tokens.length>=2){
      r={id:uid(),name:String(en.name||'').replace(/\s+/g,' ').trim(),sex:normalizeSex(en.sex)||'',cat:normalizeCategory(en.cat)||'',city:String(en.city||'').trim(),club:String(en.club||'').trim()};
      S.runners.push(r);(runnerIndex[tokens.join(' ')]||(runnerIndex[tokens.join(' ')]=[])).push(r);autoCreated++;createdRunnerIds.push(r.id);
    }
    if(r&&en.club&&!String(r.club||'').trim())r.club=String(en.club).trim();
    if(!r){
      unmatched++;var label=en.name+(matches.length>1?' (doublon : '+matches.length+' fiches)':(sourceCity?' (ville à vérifier : '+en.city+')':' (identité insuffisante)'));
      if(matches.length>1)ambiguousNames.push(label);else unmatchedNames.push(label);
      var pk=norm(en.name)+'|'+Number(en.time)+'|'+Number(en.rk||0);
      if(!seenPending[pk]){seenPending[pk]=1;pendingResults.push({pending:true,importBatchId:importBatchId,pendingKey:'pending_'+uid(),pendingName:String(en.name||'').trim(),pendingBib:String(en.bib||''),pendingCity:String(en.city||'').trim(),pendingSex:normalizeSex(en.sex)||'',pendingCat:normalizeCategory(en.cat)||'',time:Number(en.time),rk:en.rk||0,nationality:en.nationality||'',club:en.club||'',officialTime:en.officialTime||'',netTime:Number(en.netTime||0),netTimeRaw:en.netTimeRaw||'',speed:en.speed||'',categoryRank:en.categoryRank||'',sourceFormat:en.sourceFormat||'',reason:matches.length>1?'doublon':'ville_a_verifier'});}
      return;
    }
    if(seen[r.id])return;
    seen[r.id]=1;res.push({id:r.id,importBatchId:importBatchId,time:en.time,rk:en.rk||0,bib:String(en.bib||''),nationality:en.nationality||'',club:en.club||'',sex:normalizeSex(en.sex)||'',cat:normalizeCategory(en.cat)||'',officialTime:en.officialTime||'',netTime:Number(en.netTime||0),netTimeRaw:en.netTimeRaw||'',speed:en.speed||'',categoryRank:en.categoryRank||'',sourceFormat:en.sourceFormat||''});
  });
  var ex=S.races.filter(function(c){return !c.demo&&norm(c.name)===norm(name)&&c.dist===dist&&String(c.date||"")===String(date||"")})[0];if(ex)name=ex.name;
  if(!ex&&res.length<2){
    // Évite de conserver des fiches créées lors d'un collage manifestement invalide.
    S.runners=S.runners.filter(function(r){return createdRunnerIds.indexOf(r.id)<0});
    msg.race=ents.length?"Moins de 2 inscrits trouvés sur "+ents.length+" lignes. Vérifie le texte collé.":"Aucun coureur lu dans le texte collé. Colle la page entière des résultats.";return render2("races");
  }
  if(ex){
    var cityValue=(document.getElementById("crace-city").value||"").trim();if(cityValue)ex.city=cityValue;var providerValue=document.getElementById("cprovider").value;if(providerValue)ex.provider=providerValue;var resultUrl=document.getElementById("cresulturl").value.trim();if(resultUrl&&/^https:\/\//i.test(resultUrl))ex.results_url=resultUrl;var deptValue=document.getElementById("crace-dept").value;if(deptValue)ex.department=deptValue;var typeValue=document.getElementById("crace-type").value||"route";ex.type=typeValue;
    // Convertit les anciennes lignes en attente lorsqu'une fiche vient d'être créée sans ambiguïté.
    ex.results.forEach(function(old){if(!old.pending||!old.pendingName)return;var found=S.runners.filter(function(rr){return !rr.demo&&sameRunnerName(rr.name,old.pendingName)});var oc=normCity(old.pendingCity||''),fc=found.length===1?normCity(found[0].city||''):'';if(found.length===1&&(!oc||(fc&&oc===fc))){old.id=found[0].id;delete old.pending;delete old.pendingKey;delete old.pendingName;delete old.pendingCity;delete old.reason;}});
    var have={},havePending={};ex.results.forEach(function(a){if(a.id)have[a.id]=1;if(a.pending&&a.pendingName)havePending[norm(a.pendingName)+'|'+Number(a.time)+'|'+Number(a.rk||0)]=1});
    res.forEach(function(a){var old=ex.results.filter(function(x){return x.id===a.id})[0];if(!old){ex.results.push(a);have[a.id]=1;batchAdded++;}/* Un résultat déjà présent n'est jamais écrasé par un nouvel import : l'annulation du bloc reste strictement réversible. */});
    pendingResults.forEach(function(a){var pk=norm(a.pendingName)+'|'+Number(a.time)+'|'+Number(a.rk||0);if(!havePending[pk]){ex.results.push(a);havePending[pk]=1;batchAdded++;}});if(batchAdded){ex.importBatches=Array.isArray(ex.importBatches)?ex.importBatches:[];ex.importBatches.push({id:importBatchId,createdAt:new Date().toISOString(),resultCount:batchAdded,createdRunnerIds:createdRunnerIds.slice()});}
    ex.results.sort(function(a,b){return a.time-b.time});
  }else{res=res.concat(pendingResults);res.sort(function(a,b){return a.time-b.time});S.races.push({id:uid(),name:name,dist:dist,date:date,city:(document.getElementById("crace-city").value||"").trim(),provider:document.getElementById("cprovider").value||"",results_url:(/^https:\/\//i.test(document.getElementById("cresulturl").value.trim())?document.getElementById("cresulturl").value.trim():""),department:document.getElementById("crace-dept").value||"",type:document.getElementById("crace-type").value||"route",results:res,importBatches:[{id:importBatchId,createdAt:new Date().toISOString(),resultCount:res.length,createdRunnerIds:createdRunnerIds.slice()}]});batchAdded=res.length;S.races.sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0})}
  S.dist=dist;msg.name=name;msg.date=date;
  var total=S.races.filter(function(c){return !c.demo&&norm(c.name)===norm(name)&&c.dist===dist})[0].results.length;
  msg.race=ents.length+" coureurs lus, "+res.length+" associés"+(autoCreated?", "+autoCreated+" nouvelles fiches créées automatiquement":"")+(unmatched?", "+unmatched+" à vérifier":"")+". Total de la course : "+total+" coureurs."+(ambiguousNames.length?" Doublons à départager : "+ambiguousNames.slice(0,12).join(" ; ")+(ambiguousNames.length>12?"…":"")+".":"")+(unmatchedNames.length?" Identités à vérifier : "+unmatchedNames.slice(0,12).join(" ; ")+(unmatchedNames.length>12?"…":"")+".":"")+" Les fiches sont créées dès cette course et le classement ELO officiel est accessible immédiatement.";
  save(true);render2("races");
}
function addRaceOld(){
  var name=$("#cn").value.trim(),txt=$("#ctxt").value,res=[],seen={},lines=txt.split(/\n/).filter(function(l){return l.trim()});
  if(!name){msg.race="Donne un nom à la course.";return render2("races")}
  lines.forEach(function(l){
    var m=l.match(/\d{1,2}:\d{2}:\d{2}|\d{1,3}:\d{2}/);if(!m)return;
    var n=norm(l);
    for(var i=0;i<S.runners.length;i++){
      var r=S.runners[i];if(seen[r.id])continue;
      var ws=norm(r.name).trim().split(" ");
      if(ws.every(function(w){return n.indexOf(" "+w+" ")>=0})){seen[r.id]=1;res.push({id:r.id,time:secs(m[0])});break}
    }
  });
  if(res.length<2){msg.race="Moins de 2 inscrits trouvés sur "+lines.length+" lignes. Vérifie le texte collé.";return render2("races")}
  res.sort(function(a,b){return a.time-b.time});
  S.races.push({id:uid(),name:name,dist:$("#cdist").value,date:$("#cdate").value,results:res});
  S.races.sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0});
  S.dist=$("#cdist").value;msg.race="";save(true);render2("rank");
}
function render2(v){var was=S.view;if(was==="races"&&v!=="races")raceListScrollY=window.scrollY||raceListScrollY;S.view=v;render();if(v==="races"){requestAnimationFrame(function(){window.scrollTo(0,raceListScrollY||0);});}else window.scrollTo(0,0)}
function arrows(){var t=document.getElementById("topbtn"),d=document.getElementById("botbtn"),y=window.scrollY||0,hh=document.documentElement.scrollHeight,vh=window.innerHeight||0;if(t)t.style.display=y>250?"block":"none";if(d)d.style.display=(hh-vh-y>250)?"block":"none"}
window.addEventListener("scroll",arrows);window.addEventListener("resize",arrows);setTimeout(arrows,50);
document.addEventListener("input",function(e){
  if(e.target.id==="news-admin-search"){
    var query=norm(e.target.value||"").trim(),terms=query.split(/\\s+/).filter(Boolean);
    document.querySelectorAll("#news-admin-list .news-admin-row").forEach(function(row){
      var hay=row.getAttribute("data-news-search")||"";
      row.hidden=terms.length>0&&!terms.every(function(term){return hay.indexOf(term)>=0;});
    });
    return;
  }
  if(e.target.id==="race-runner-search"){
    S.raceResultsQuery=e.target.value||"";S.raceResultsPage=1;
    var list=document.getElementById("race-result-list");
    if(!list)return;
    var course=S.races.filter(function(c){return String(c.id)===String(S.open);})[0];
    if(!course)return;
    var by={};S.runners.forEach(function(r){by[r.id]=r;});
    function fmt(t){var h=Math.floor(t/3600),m=Math.floor(t%3600/60),sec=Math.round(t%60);if(sec===60){sec=0;m++;}return h+":"+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");}
    list.innerHTML=raceResultsBody(course,by,fmt);
    return;
  }
  if(e.target.id==="upcoming-search"){
    window.upcomingSearchText=e.target.value;
    refreshUpcomingSearchResults();
    return;
  }
  if(e.target.id==="cex"){
    var box=document.getElementById('cexresults'),query=norm(e.target.value).trim();if(!box)return;
    if(query.length<2){box.hidden=true;box.innerHTML='';return;}
    var idx=getRaceListIndex(),matches=[];
    for(var ri=0;ri<idx.names.length;ri++){if(idx.normalizedNames[ri].indexOf(query)>=0){matches.push(idx.names[ri]);if(matches.length>=12)break;}}
    box.innerHTML=matches.length?matches.map(function(name){return '<button type="button" class="ghost" style="display:block;width:100%;text-align:left;margin:2px 0" data-act="selectexistingrace" data-v="'+esc(name)+'">'+esc(name)+'</button>';}).join(''):'<p class="meta">Aucune course trouvée.</p>';
    box.hidden=false;return;
  }
  if(e.target.id==="srch"){
    // Filtrage immédiat sans perdre le focus à chaque caractère saisi.
    var value=e.target.value, start=e.target.selectionStart, end=e.target.selectionEnd;
    S.q=value;S.rankPage=1;render();
    var next=document.getElementById("srch");
    if(next){next.focus();try{next.setSelectionRange(start,end)}catch(ignoreSearchSelection){}}
    return;
  }
  if(e.target.id==="profilelookup"){
    var box=document.getElementById('profilelookupresults');if(!box)return;
    var q=norm(e.target.value).trim();if(q.length<2){box.innerHTML='<p class="meta">Tape au moins 2 lettres.</p>';return;}
    var terms=q.split(/\s+/).filter(Boolean),found=S.runners.filter(function(r){if(isAnonymousRunnerName(r.name))return false;var n=norm(r.name);return terms.every(function(t){return n.indexOf(t)>=0});});
    found.sort(function(a,b){var an=norm(a.name).trim(),bn=norm(b.name).trim(),as=an.indexOf(q)===0?0:1,bs=bn.indexOf(q)===0?0:1;return as-bs||an.localeCompare(bn,'fr');});
    found=found.slice(0,12);
    box.innerHTML=found.length?'<div class="meta">'+found.length+' fiche(s) trouvée(s)'+(found.length===12?' — précise la recherche si besoin':'')+'</div>'+found.map(function(r){return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid var(--line);padding:7px 0;min-width:0"><span style="min-width:0;overflow-wrap:anywhere"><strong>'+esc(runnerDisplayName(r))+'</strong><span class="meta"> · '+esc(r.cat||'Catégorie ?')+' · '+esc(normalizeSex(r.sex)==='F'?'Femme':normalizeSex(r.sex)==='H'?'Homme':'Sexe ?')+'</span></span><button type="button" class="ghost" data-act="publicprofile" data-v="'+esc(r.id)+'">Voir la fiche</button></div>';}).join(''):'<p class="meta">Aucun coureur trouvé. Vérifie l’orthographe.</p>';
  }
  if(e.target.id==="bugtxt"){var a=$("#bugmail");if(a)a.href="mailto:"+CONTACT+"?subject="+encodeURIComponent("Bug Elo Course")+"&body="+encodeURIComponent(e.target.value+"\n\n---\nAppareil : "+navigator.userAgent)}
  if(e.target.id==="runnersearch"){
    window.selectedRunnerLink=null;
    var box=document.getElementById("runnersearchresults");
    if(!box)return;
    var q=norm(e.target.value).trim();
    if(q.length<2){box.innerHTML='<p class="meta">Tape au moins 2 lettres pour rechercher ta fiche.</p>';return;}
    var terms=q.split(/\s+/).filter(Boolean);
    var found=S.runners.filter(function(r){
      if(isAnonymousRunnerName(r.name))return false;
      var name=norm(r.name),parts=name.trim().split(/\s+/).filter(Boolean);
      return terms.every(function(t){return name.indexOf(t)>=0||parts.some(function(part){return part.indexOf(t)===0})});
    });
    found.sort(function(a,b){
      var an=norm(a.name).trim(),bn=norm(b.name).trim(),aq=terms.every(function(t){return an.indexOf(t)>=0}),bq=terms.every(function(t){return bn.indexOf(t)>=0});
      return (aq===bq?0:aq?-1:1)||an.localeCompare(bn,'fr');
    });
    found=found.slice(0,12);
    box.innerHTML=found.length?'<div class="meta">'+found.length+' fiche(s) proposée(s)'+(found.length===12?' — affine la recherche si besoin':'')+'</div>'+found.map(function(r){return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid var(--line);padding:7px 0"><span><strong>'+esc(r.name)+'</strong><span class="meta"> · '+esc(r.cat||'Catégorie ?')+'</span></span><button type="button" class="account-choice" data-act="selectrunnerlink" data-v="'+esc(r.id)+'">Choisir</button></div>'}).join(''):'<p class="meta">Aucune fiche trouvée. Essaie avec le nom et le prénom, ou une autre orthographe.</p>';
  }
});
(function(){
  var ghostFrame=document.getElementById("ghost-frame");
  window.addEventListener("message",function(event){
    if(!ghostFrame||event.source!==ghostFrame.contentWindow||!event.data||event.data.type!=="elo-ghost-height")return;
    var height=Number(event.data.height);
    if(Number.isFinite(height))ghostFrame.style.height=Math.max(1,Math.min(12000,height+4))+"px";
  });
})();

function getGhostDataTarget(){var frame=document.getElementById("ghost-frame");if(frame&&frame.contentWindow)return frame.contentWindow;if(/^\/ghost-(duel|toi-vs-toi|course-virtuelle|calculateur-allure|parcours-records)\.html$/.test(location.pathname))return window;return null;}

function sendGhostVirtualRaceTitles(){
  var target=getGhostDataTarget();if(!target||!Array.isArray(S.races)||!Array.isArray(S.runners))return;
  function getDistance(c){var raw=String(c.dist||c.distance||"").trim().replace(",",".");var d=parseFloat(raw);if(!(d>0)){var n=norm(raw);if(n.indexOf("semi")>=0)d=21.0975;else if(n.indexOf("marathon")>=0)d=42.195;}return Number.isFinite(d)&&d>0?d:0;}
  function seconds(v){if(typeof v==="number"&&isFinite(v))return v;var raw=String(v==null?"":v).trim();if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);if(raw.indexOf(":")>=0){var p=raw.split(":").map(Number);if(p.every(Number.isFinite)){var n=0;p.forEach(function(x){n=n*60+x;});return n;}}return 0;}
  function format(t){t=Math.round(t);var h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=t%60;return(h?String(h).padStart(2,"0")+":":"")+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");}
  function deptCode(c){var raw=String(c.department||c.departement||c.dept||"").trim(),n=norm(raw);if(/\b49\b/.test(raw)||n.indexOf("maine et loire")>=0)return"49";if(/\b53\b/.test(raw)||n.indexOf("mayenne")>=0)return"53";if(/\b72\b/.test(raw)||n.indexOf("sarthe")>=0)return"72";return"";}
  var runnersById=Object.create(null);S.runners.forEach(function(r){if(r&&r.id)runnersById[String(r.id)]=r;});
  var races=S.races.filter(function(c){
    if(!c||c.id==null||!Array.isArray(c.results)||!c.results.some(function(a){return a&&!a.pending;}))return false;
    if(["49","53","72"].indexOf(deptCode(c))<0)return false;
    return raceDiscipline(c)==="route"||raceDiscipline(c)==="nature";
  }).map(function(c){
    var bestH=null,bestF=null,valid=0,seen=Object.create(null);
    (c.results||[]).forEach(function(a){
      if(!a||a.pending||a.id==null||seen[String(a.id)])return;
      var runner=runnersById[String(a.id)];if(!runner)return;
      var t=seconds(a.time);if(!(t>0))return;
      seen[String(a.id)]=1;valid++;
      var sex=normalizeSex(runner.sex),item={time:t,timeText:format(t),name:String(runner.name||"Coureur")};
      if(sex==="H"&&(!bestH||t<bestH.time))bestH=item;
      if(sex==="F"&&(!bestF||t<bestF.time))bestF=item;
    });
    if(!valid)return null;
    return{id:String(c.id),name:String(c.name||c.nom||"Course"),date:String(c.date||""),distance:getDistance(c),type:raceDiscipline(c),participantCount:valid,city:String(c.city||c.location||c.commune||""),department:deptCode(c),bestH:bestH,bestF:bestF};
  }).filter(Boolean).sort(function(a,b){return String(b.date).localeCompare(String(a.date));});
  try{target.postMessage({type:"elo-ghost-virtual-races",races:races},"*");}catch(e){}
}
function sendGhostRaceTitles(){
  var target=getGhostDataTarget();
  if(!target||!Array.isArray(S.races)||!Array.isArray(S.runners))return;
  var st=eloCache.all||ALL||{};
  var races=S.races.filter(function(c){return !!linkedRunner&&Array.isArray(c.results)&&c.results.some(function(a){return !a.pending&&String(a.id)===String(linkedRunner);});}).map(function(c){
    var rawDist=String(c.dist||c.distance||"").trim(),dist=parseFloat(rawDist.replace(",","."));
    if(!(dist>0)){var nd=norm(rawDist);if(nd.indexOf("semi")>=0)dist=21.0975;else if(nd.indexOf("marathon")>=0)dist=42.195;}
    if(!(dist>0))return null;
    return {id:String(c.id),name:String(c.name||c.nom||"Course"),date:c.date||"",type:String(c.type||c.discipline||c.category||"Route"),distance:dist,participantCount:(Array.isArray(c.results)?c.results.length:0)};
  }).filter(Boolean).sort(function(a,b){return String(b.date||"").localeCompare(String(a.date||""));});
  var current=linkedRunner?st[String(linkedRunner)+"|X"]:null;
  try{target.postMessage({type:"elo-ghost-real-races",races:races,currentRunnerId:linkedRunner||null,currentRunnerElo:current&&current.n?Math.round(Number(current.elo)):null,currentRunnerN:current?Number(current.n):null,currentRunnerK:current?(current.n<5?40:24):null},"*");}catch(e){}
}
(function(){
  var target=getGhostDataTarget();if(!target)return;
  function sendError(message){try{target.postMessage({type:"elo-ghost-race-data",error:message},"*");}catch(e){}}
  window.addEventListener("message",function(event){
    if(event.source!==target||!event.data||event.data.type!=="elo-ghost-request-race")return;
    var course=S.races.find(function(c){return String(c.id)===String(event.data.raceId);});
    if(!course){sendError("Cette course n’a pas été retrouvée dans les données réelles. Choisis-la à nouveau.");return;}
    if(!linkedRunner){sendError("Connecte-toi à ton compte coureur pour retrouver ta position dans cette course.");return;}
    var st=eloCache.all||ALL||{},ownElo=st[String(linkedRunner)+"|X"];
    if(!ownElo||!Number(ownElo.n)||!Number.isFinite(Number(ownElo.elo))){sendError("Ton ELO officiel n’est pas encore disponible. Attends la fin du calcul du classement puis réessaie.");return;}
    function toSeconds(v){if(typeof v==="number"&&isFinite(v))return v;var raw=String(v||"").trim();if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);if(raw.indexOf(":")>=0){var parts=raw.split(":").map(Number);if(parts.every(Number.isFinite)){var total=0;parts.forEach(function(x){total=total*60+x;});return total;}}return 0;}
    function getRank(a){var n=Number(a&&(a.rk||a.rank||a.position));return Number.isFinite(n)&&n>0?n:null;}
    var ordered=(Array.isArray(course.results)?course.results:[]).filter(function(a){return a&&!a.pending&&a.id&&toSeconds(a.time)>0;});
    ordered.sort(function(a,b){var ra=getRank(a),rb=getRank(b);if(ra!==null&&rb!==null&&ra!==rb)return ra-rb;if(ra!==null&&rb===null)return -1;if(ra===null&&rb!==null)return 1;return toSeconds(a.time)-toSeconds(b.time);});
    var ownIndex=ordered.findIndex(function(a){return String(a.id)===String(linkedRunner);});
    if(ownIndex<0){sendError("Tu ne figures pas dans les résultats de cette course. Choisis une course à laquelle tu as participé.");return;}
    var ownResult=ordered[ownIndex],ownTime=toSeconds(ownResult.time);
    var selected=ordered.slice(Math.max(0,ownIndex-10),Math.min(ordered.length,ownIndex+11)).filter(function(a){return String(a.id)!==String(linkedRunner);});
    var runners=[];
    selected.forEach(function(a){var p=st[String(a.id)+"|X"];if(!p||!Number(p.n)||!Number.isFinite(Number(p.elo)))return;var r=S.runners.find(function(x){return String(x.id)===String(a.id);})||{};runners.push({name:r.name||r.nom||a.name||a.nom||"Coureur",club:r.club||a.club||"",elo:Math.round(Number(p.elo)),experience:Number(p.n)||0,time:toSeconds(a.time),rank:getRank(a)});});
    if(runners.length<1){sendError("Il n’y a pas assez de coureurs avec un ELO calculé autour de ta position pour lancer cette simulation.");return;}
    function fmt(t){var h=Math.floor(t/3600),m=Math.floor((t%3600)/60),s=Math.floor(t%60);return h?String(h).padStart(2,"0")+":"+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0"):String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");}
    var rawDist=String(course.dist||course.distance||"").trim(),dist=parseFloat(rawDist.replace(",","."));
    if(!(dist>0)){var nd=norm(rawDist);if(nd.indexOf("semi")>=0)dist=21.0975;else if(nd.indexOf("marathon")>=0)dist=42.195;}
    if(!(dist>0)){sendError("La distance de cette course n’est pas renseignée.");return;}
    try{target.postMessage({type:"elo-ghost-race-data",race:{id:String(course.id),name:String(course.name||course.nom||"Course"),date:course.date||"",type:String(course.type||course.discipline||course.category||"Route"),distance:dist,participantCount:ordered.length,nearbyCount:runners.length,currentRunnerRank:getRank(ownResult)||ownIndex+1,defaultTime:fmt(ownTime),runners:runners}},"*");}catch(e){}
  });
})();

(function(){
var target=getGhostDataTarget();if(!target)return;
var virtualRaceCacheId=null,virtualRaceCache=[];
function seconds(v){if(typeof v==="number"&&isFinite(v))return v;var raw=String(v==null?"":v).trim();if(/^\d+(?:\.\d+)?$/.test(raw))return Number(raw);if(raw.indexOf(":")>=0){var p=raw.split(":").map(Number);if(p.every(Number.isFinite)){var n=0;p.forEach(function(x){n=n*60+x;});return n;}}return 0;}
function format(t){t=Math.max(0,Math.round(t));var h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=t%60;return(h?String(h).padStart(2,"0")+":":"")+String(m).padStart(2,"0")+":"+String(s).padStart(2,"0");}
function normalize(v){return String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
function distance(c){var raw=String(c.dist||c.distance||"").trim().replace(",",".");var d=parseFloat(raw);if(!(d>0)){var n=normalize(raw);if(n.indexOf("semi")>=0)d=21.0975;else if(n.indexOf("marathon")>=0)d=42.195;}return Number.isFinite(d)&&d>0?d:0;}
function validName(name){var n=normalize(name);return !!n&&!/(^| )(xxx+|anonyme|anonymous|inconnu|inconnue|masked)( |$)/.test(n);}
window.addEventListener("message",function(event){
if(event.source!==target||!event.data)return;var d=event.data;
if(d.type==="elo-ghost-request-virtual-races"){sendGhostVirtualRaceTitles();return;}
if(d.type==="elo-ghost-request-elo"){if(eloCache.all){sendGhostRaceTitles();}else{var ready=compute(undefined,"all");if(ready&&Object.keys(ready).length){ALL=ready;sendGhostRaceTitles();}}return;}
if(d.type!=="elo-ghost-request-virtual-race")return;
var course=(S.races||[]).find(function(c){return String(c.id)===String(d.raceId);});
if(!course){target.postMessage({type:"elo-ghost-virtual-race-data",raceId:String(d.raceId),requestId:d.requestId,error:"Cette course n'a pas été retrouvée dans les données ELO COURSE."},"*");return;}
if(virtualRaceCacheId!==String(course.id)){
var runnerById=new Map((S.runners||[]).map(function(r){return[String(r.id),r];})),all=[];
(course.results||[]).forEach(function(a){if(!a||a.pending||a.id==null)return;var runner=runnerById.get(String(a.id));if(!runner)return;var name=String(runner.name||runner.nom||a.name||a.nom||"").trim();if(!validName(name))return;var time=seconds(a.time);if(!(time>0))return;var rankRaw=a.rk!=null?a.rk:(a.rank!=null?a.rank:a.position),rank=Number(rankRaw);all.push({id:String(runner.id),name:name,club:String(runner.club||a.club||""),category:String(runner.cat||runner.category||""),rank:Number.isFinite(rank)&&rank>0?rank:null,time:time,timeText:format(time)});});
all.sort(function(a,b){if(a.rank!==null&&b.rank!==null&&a.rank!==b.rank)return a.rank-b.rank;if(a.rank!==null&&b.rank===null)return -1;if(a.rank===null&&b.rank!==null)return 1;return a.time-b.time;});
virtualRaceCacheId=String(course.id);virtualRaceCache=all;
}
var all=virtualRaceCache,q=normalize(d.query),matches=q?all.filter(function(r){return normalize(r.name+" "+r.club).indexOf(q)>=0;}):all,limit=q?40:60;
target.postMessage({type:"elo-ghost-virtual-race-data",raceId:String(course.id),requestId:d.requestId,totalParticipants:all.length,matchingCount:matches.length,participants:matches.slice(0,limit),distance:distance(course)},"*");
});
})();


var newsUploadedImageUrl="";
document.addEventListener("change",function(e){
  if(!e.target||e.target.id!=="news-image-file")return;
  var file=e.target.files&&e.target.files[0];if(!file)return;
  if(!S.admin||!authUser||authUser.id!==ADMIN_AUTH_USER_ID){alert("Action réservée à l’administration.");e.target.value="";return;}
  if(["image/jpeg","image/png","image/webp"].indexOf(file.type)<0||file.size>5*1024*1024){alert("Choisis une image JPG, PNG ou WebP de 5 Mo maximum.");e.target.value="";return;}
  var status=document.getElementById("news-admin-status");
  if(status)status.textContent="Envoi de la photo…";
  var fileToUpload=file;
  (async function(){try{
    var path="editorial-news/"+Date.now()+"-"+fileToUpload.name.replace(/[^a-zA-Z0-9._-]/g,"_");
    var up=await sb.storage.from("elo-upcoming-posters").upload(path,fileToUpload,{cacheControl:"3600",contentType:fileToUpload.type,upsert:false});if(up.error)throw up.error;
    newsUploadedImageUrl=sb.storage.from("elo-upcoming-posters").getPublicUrl(path).data.publicUrl;
    var imageField=document.getElementById("news-image");if(imageField)imageField.value=newsUploadedImageUrl;
    var currentStatus=document.getElementById("news-admin-status");if(currentStatus)currentStatus.textContent="Photo envoyée. Enregistre maintenant l’article.";
  }catch(err){var currentStatus=document.getElementById("news-admin-status");if(currentStatus)currentStatus.textContent="Envoi impossible : "+(err.message||"erreur Supabase");}})();
});

document.addEventListener("change",function(e){if(e.target&&e.target.id==="orgposter"){var file=e.target.files&&e.target.files[0],preview=document.getElementById("orgposterpreview"),box=document.getElementById("orgposterpreviewbox");if(!file)return;if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){alert("Choisis une image JPG, PNG ou WebP de 5 Mo maximum.");e.target.value="";return;}if(preview){preview.src=URL.createObjectURL(file);if(box)box.style.display="block";}else{var wrap=document.createElement("div");wrap.style.cssText="margin:8px 0 14px";var img=document.createElement("img");img.id="orgposterpreview";img.alt="Aperçu de la nouvelle affiche";img.src=URL.createObjectURL(file);img.style.cssText="display:block;width:100%;max-width:320px;max-height:220px;object-fit:contain;border-radius:12px;background:#0B1724";wrap.appendChild(img);e.target.insertAdjacentElement("afterend",wrap);}}else if(e.target&&e.target.id==="signupdob"){var box=document.getElementById("signupguardianbox");if(box){var v=e.target.value,parts=v.split("-").map(Number),now=new Date(),age=now.getFullYear()-parts[0];if(now.getMonth()+1<parts[1]||(now.getMonth()+1===parts[1]&&now.getDate()<parts[2]))age--;var minor=!!v&&age<18;box.style.display=minor?"block":"none";if(!minor){var consent=document.getElementById("signupguardian"),mail=document.getElementById("signupguardianemail");if(consent)consent.checked=false;if(mail)mail.value="";}}}});
document.addEventListener("change",function(e){if(e.target.matches("[data-race-select]")){raceListScrollY=window.scrollY||0;S.open=e.target.value;render();requestAnimationFrame(function(){window.scrollTo(0,raceListScrollY);});}else if(e.target.id==="cdist"){if(e.target.value!=="Autre"){var customDistance=document.getElementById("cdistother");if(customDistance)customDistance.value="";}}else if(e.target.id==="cdistother"){if(e.target.value.trim()){var distanceSelect=document.getElementById("cdist");if(distanceSelect)distanceSelect.value="Autre";}}else if(e.target.id==="srch"){S.q=e.target.value;S.rankPage=1;render()}else if(e.target.id==="grp"){S.group=e.target.value;S.rankPage=1;savePrefs();render()}});
// Navigation latérale traitée en phase capture : garantit que le menu reste actif
// même lorsqu’un composant de la vue courante intercepte les clics en phase normale.
document.addEventListener("change",function(e){
  var input=e.target;
  if(!input||!input.dataset||!input.dataset.upcomingPoster)return;
  var raceId=input.dataset.upcomingPoster,file=input.files&&input.files[0];
  if(!file)return;
  if(!S.admin||!authUser||authUser.id!==ADMIN_AUTH_USER_ID){alert("Action réservée à l’administration.");input.value="";return;}
  if(["image/jpeg","image/png","image/webp"].indexOf(file.type)<0||file.size>5*1024*1024){alert("Choisis une image JPG, PNG ou WebP de 5 Mo maximum.");input.value="";return;}
  (async function(){
    input.disabled=true;
    try{
      var extension=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
      var path=raceId+"/"+Date.now()+"."+extension;
      var uploaded=await sb.storage.from("elo-upcoming-posters").upload(path,file,{cacheControl:"3600",contentType:file.type,upsert:false});
      if(uploaded.error)throw uploaded.error;
      var publicUrl=sb.storage.from("elo-upcoming-posters").getPublicUrl(path).data.publicUrl;
      var updated=await sb.from("elo_upcoming_courses").update({poster_url:publicUrl}).eq("id",raceId).select("id").single();
      if(updated.error)throw updated.error;
      upcomingCourses=upcomingCourses.map(function(c){return c.id===raceId?Object.assign({},c,{poster_url:publicUrl}):c;});
      render();
    }catch(error){alert("Impossible d’enregistrer l’affiche : "+(error&&error.message?error.message:"erreur inconnue"));input.disabled=false;}
  })();
});
document.addEventListener("change",function(e){
  if(e.target.id!=="race-page-jump")return;
  var course=S.races.filter(function(c){return String(c.id)===String(S.open);})[0],list=document.getElementById("race-result-list");
  if(!course||!list)return;
  var total=(course.results||[]).length,pages=Math.max(1,Math.ceil(total/100));S.raceResultsPage=Math.min(pages,Math.max(1,Number(e.target.value)||1));
  var by={};S.runners.forEach(function(r){by[r.id]=r;});function fmt(t){var h=Math.floor(t/3600),m=Math.floor(t%3600/60),sec=Math.round(t%60);if(sec===60){sec=0;m++;}return h+":"+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");}list.innerHTML=raceResultsBody(course,by,fmt);
});

function openEloStory(runnerId){
  var runner=S.runners.filter(function(x){return String(x.id)===String(runnerId)})[0];
  if(!runner){alert("Profil coureur introuvable.");return;}
  var state=computeProfile(runnerId,"all"),stats=state&&state[runnerId+"|X"];
  var rankData=profileRankIndex(compute(undefined,"all")),generalRank=rankData.global[runnerId]||0;
  var races=S.races.filter(function(c){return !isProfileResultExcluded(runnerId,c.id)&&c.results.some(function(a){return String(a.id)===String(runnerId)&&!a.pending;})}).sort(function(a,b){return String(b.date||"").localeCompare(String(a.date||""));});
  var last=races[0]||null,lastResult=last&&last.results.filter(function(a){return String(a.id)===String(runnerId)&&!a.pending;})[0];
  // Le département de la Story vient de la fiche du coureur (inscription), jamais de sa dernière course.
  var runnerProfileDetails=runnerDetails&&runnerDetails[runnerId]?runnerDetails[runnerId]:{};
  var deptRaw=String(runner.department||runner.departement||runner.dept||runnerProfileDetails.department||runnerProfileDetails.departement||runnerProfileDetails.dept||"").trim();
  var deptNorm=norm(deptRaw);
  var deptCode=/\b49\b/.test(deptRaw)||deptNorm.indexOf("maine et loire")>=0?"49":/\b53\b/.test(deptRaw)||deptNorm.indexOf("mayenne")>=0?"53":/\b72\b/.test(deptRaw)||deptNorm.indexOf("sarthe")>=0?"72":"";
  var elo=stats&&stats.n?formatElo(stats.elo):"Non classé";
  var delta=stats&&stats.n?Math.round(stats.elo-1500):null;
  var raceLabel=last?(last.name||"Dernière course")+" · "+(last.dist||"")+(lastResult&&lastResult.time?" · "+formatTime(Number(lastResult.time)):""):"Aucune course enregistrée";
  var modal=document.createElement("div");modal.id="elo-story-modal";
  modal.style.cssText="position:fixed;inset:0;z-index:3000;background:rgba(2,8,18,.94);display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto";
  modal.innerHTML='<div style="width:min(100%,760px);max-height:96vh;overflow:auto;background:#122235;border:1px solid #355269;border-radius:16px;padding:16px;color:#f3f6fa;text-align:center"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px"><strong style="font-size:18px">Ma Story ELO COURSE</strong><button type="button" class="ghost" id="eloStoryClose">✕ Fermer</button></div><canvas id="eloStoryCanvas" width="1080" height="1920" style="display:block;width:min(100%,360px);height:auto;margin:0 auto 14px;border-radius:16px;border:1px solid #355269"></canvas><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button type="button" class="btn" id="eloStoryDownload">Télécharger la Story PNG</button><button type="button" class="ghost" id="eloStoryShare">Partager</button><button type="button" class="ghost" id="eloStoryCopy">Copier le texte</button></div><p id="eloStoryStatus" class="meta" aria-live="polite" style="margin:10px 0 0"></p></div>';
  document.body.appendChild(modal);
  var canvas=modal.querySelector("#eloStoryCanvas"),ctx=canvas.getContext("2d"),W=1080,H=1920;
  function rr(x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill();}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.stroke();}}
  function fitText(text,x,y,max,font,color,align){ctx.font=font;ctx.fillStyle=color;ctx.textAlign=align||"left";var value=String(text||"");while(value.length>4&&ctx.measureText(value).width>max)value=value.slice(0,-2)+"…";ctx.fillText(value,x,y);}
  var bg=ctx.createLinearGradient(0,0,W,H);bg.addColorStop(0,"#07172d");bg.addColorStop(.52,"#12345c");bg.addColorStop(1,"#06101f");ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
  var glow=ctx.createRadialGradient(850,280,20,850,280,620);glow.addColorStop(0,"rgba(56,189,248,.34)");glow.addColorStop(1,"rgba(56,189,248,0)");ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
  rr(42,42,996,1836,48,null,"rgba(125,211,252,.35)");
  fitText("ELO COURSE",100,145,600,"800 38px system-ui","#38bdf8");
  fitText(deptCode?"DÉPARTEMENT "+deptCode:"DÉPARTEMENT NON RENSEIGNÉ",980,145,700,"700 25px system-ui","#c4d9ec","right");
  fitText(runner.name,100,310,880,"800 68px system-ui","#ffffff");
  rr(100,355,240,64,32,"rgba(56,189,248,.16)","rgba(56,189,248,.55)");
  fitText("CAT. "+(normalizeCategory(runner.cat)||"—"),220,398,210,"700 28px system-ui","#7dd3fc","center");
  rr(100,500,880,500,42,"rgba(13,32,62,.88)","rgba(56,189,248,.4)");
  fitText("SCORE ELO ACTUEL",540,600,700,"700 30px system-ui","#a9bdd1","center");
  fitText(elo,540,805,780,"700 150px system-ui","#ffffff","center");
  var deltaLabel=delta===null?"Historique ELO en cours":(delta>0?"+":"")+delta+" ELO depuis les débuts";
  rr(260,860,560,82,41,delta!==null&&delta>=0?"rgba(34,197,94,.16)":"rgba(249,115,22,.15)",delta!==null&&delta>=0?"#22c55e":"#f97316");
  fitText(deltaLabel,540,913,520,"800 30px system-ui",delta!==null&&delta>=0?"#4ade80":"#fdba74","center");
  rr(100,1050,880,250,34,"rgba(13,32,62,.8)","rgba(125,211,252,.25)");
  fitText("CLASSEMENT GÉNÉRAL",540,1120,760,"700 27px system-ui","#a9bdd1","center");
  fitText(generalRank?generalRank+"e / "+rankData.total:"Non classé",540,1225,760,"700 76px system-ui","#7dd3fc","center");
  rr(100,1350,880,270,34,"rgba(13,32,62,.8)","rgba(125,211,252,.25)");
  fitText("DERNIÈRE COURSE",150,1420,780,"700 27px system-ui","#a9bdd1");
  fitText(raceLabel,150,1495,780,"700 32px system-ui","#ffffff");
  fitText(last&&last.date?new Date(last.date+"T12:00:00").toLocaleDateString("fr-FR",{day:"numeric",month:"long",year:"numeric"}):"",150,1555,780,"500 25px system-ui","#a9bdd1");
  fitText("elo-course.eu",540,1765,800,"800 40px system-ui","#ffffff","center");
  fitText("COURSES SUR ROUTE & COURSES NATURE · 49 · 53 · 72",540,1815,900,"600 21px system-ui","#8da6bf","center");
  var status=modal.querySelector("#eloStoryStatus");
  function caption(){return "Mon profil ELO COURSE : "+elo+(delta!==null?" ("+(delta>0?"+":"")+delta+" ELO depuis mes débuts)":"")+". Classement général : "+(generalRank?generalRank+"e":"non classé")+". "+raceLabel+". https://elo-course.eu";}
  function download(){var a=document.createElement("a");a.download="elo-course-story-"+String(runner.name||"cou reur").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".png";a.href=canvas.toDataURL("image/png");a.click();status.textContent="Story PNG 1080 × 1920 téléchargée.";}
  modal.querySelector("#eloStoryClose").addEventListener("click",function(){modal.remove();});
  modal.addEventListener("click",function(e){if(e.target===modal)modal.remove();});
  modal.querySelector("#eloStoryDownload").addEventListener("click",download);
  modal.querySelector("#eloStoryCopy").addEventListener("click",function(){if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(caption()).then(function(){status.textContent="Texte copié."}).catch(function(){status.textContent="Copie indisponible sur ce navigateur."});else status.textContent="Copie indisponible sur ce navigateur.";});
  modal.querySelector("#eloStoryShare").addEventListener("click",function(){canvas.toBlob(async function(blob){if(!blob){status.textContent="Création de l’image impossible.";return;}var file=new File([blob],"elo-course-story.png",{type:"image/png"});try{if(navigator.share&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({title:"Ma Story ELO COURSE",text:caption(),files:[file]});status.textContent="Fenêtre de partage ouverte.";}else{download();status.textContent="Le partage d’image n’est pas disponible ici : le PNG a été téléchargé.";}}catch(err){if(err&&err.name!=="AbortError")status.textContent="Partage indisponible. Tu peux télécharger le PNG.";}},"image/png");});
}
// Pages Umami : désactivation du pageview automatique dans index.html,
// puis envoi manuel pour l'accueil initial et chaque rubrique de cette SPA.
function trackEloUmamiView(destination){
  try{
    var umamiViews={
      accueil:{url:"/accueil",title:"Accueil - ELO COURSE"},
      rank:{url:"/rubrique/classement",title:"Classement ELO - ELO COURSE"},
      races:{url:"/rubrique/courses",title:"Courses et résultats - ELO COURSE"},
      upcoming:{url:"/rubrique/courses-a-venir",title:"Courses à venir - ELO COURSE"},
      me:{url:"/rubrique/profil",title:"Profil coureur - ELO COURSE"},
      help:{url:"/rubrique/reglement",title:"Règlement - ELO COURSE"},
      chrono:{url:"/rubrique/chrono",title:"Chronométrage - ELO COURSE"},
      organizer:{url:"/rubrique/organisateur",title:"Espace organisateur - ELO COURSE"},
      live:{url:"/rubrique/direct",title:"Suivi en direct - ELO COURSE"},
      ghost:{url:"/rubrique/mode-ghost",title:"Mode Ghost - ELO COURSE"}
    };
    var umamiView=umamiViews[destination];
    if(umamiView&&window.umami&&typeof window.umami.track==="function"){
      window.umami.track(function(props){
        return Object.assign({},props,{url:umamiView.url,title:umamiView.title});
      });
    }
  }catch(umamiError){
    console.warn("Suivi Umami de la rubrique indisponible.",umamiError);
  }
}
// La page d'arrivée est aussi enregistrée, y compris les liens directs vers une course.
window.addEventListener("load",function(){
  trackEloUmamiView(S.view);
},{once:true});

document.addEventListener("click",function(e){
  var target=e.target;
  var navButton=target&&target.closest?target.closest(".nav button[data-act=\"view\"]"):null;
  if(!navButton)return;
  e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
  var destination=navButton.dataset.v;
  if(["accueil","rank","races","newsadmin","me","help","chrono","organizer","upcoming","live","ghost"].indexOf(destination)<0)return;
  S.testPreview=null;S.publicProfile=null;
  // Basculer immédiatement la vue : le menu ne doit jamais laisser
  // l'utilisateur prisonnier du classement si un rendu secondaire échoue.
  S.view=destination;
  document.querySelectorAll("main .view").forEach(function(section){
    section.classList.toggle("on",section.id==="v-"+destination);
  });
  document.querySelectorAll(".nav button").forEach(function(button){
    button.setAttribute("aria-current",button.dataset.v===destination?"true":"false");
  });
  try{
    render2(destination);
  }catch(error){
    console.error("Erreur d'affichage de la rubrique "+destination,error);
    var active=document.getElementById("v-"+destination);
    if(active){
      active.classList.add("on");
      active.innerHTML='<h2>'+(destination==="races"?"Courses":"Rubrique")+'</h2><p class="msg" role="alert">La rubrique n’a pas pu se charger complètement. Recharge la page ; si le problème persiste, transmets ce message : '+String(error&&error.message||error).replace(/[&<>"']/g,function(c){return ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]})+'</p>';
    }
  }
  if(destination==="upcoming")loadUpcomingCourses();
  // Envoi explicite de la page vue correspondant à la rubrique sélectionnée.
  trackEloUmamiView(destination);
},true);

document.addEventListener("input",function(e){
  if(!e.target)return;
  if(e.target.id==="duplicateRunnerSearch"){
    var out=document.getElementById("duplicateRunnerResults");
    if(out)out.innerHTML=duplicateRunnerCandidatesHTML(e.target.value)+'<div id="manual-duplicate-panel">'+manualDuplicatePanelHTML()+'</div>';
    return;
  }
  if(e.target.id==="dupManualSearchA"||e.target.id==="dupManualSearchB"){
    var target=e.target.id==="dupManualSearchA"?"a":"b",host=document.getElementById(target==="a"?"dupManualResultsA":"dupManualResultsB");
    if(host)host.innerHTML=manualDuplicatePickerHTML(target,e.target.value);
  }
});
document.addEventListener("click",function(e){
  var b=e.target&&e.target.closest?e.target.closest("[data-act]"):null;if(!b)return;
  if(b.dataset.act==="dupmanualselect"){
    var target=b.dataset.target,id=b.dataset.id,runner=S.runners.filter(function(r){return String(r.id)===String(id)})[0];if(!runner)return;
    manualDuplicateSelection[target]=runner;
    var chosen=document.getElementById(target==="a"?"dupManualChosenA":"dupManualChosenB");if(chosen)chosen.textContent=runnerDisplayName(runner)+" · "+(normalizeCategory(runner.cat)||"Catégorie inconnue");
    var results=document.getElementById(target==="a"?"dupManualResultsA":"dupManualResultsB");if(results)results.innerHTML="";
    return;
  }
  if(b.dataset.act==="dupmanualadd"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var a=manualDuplicateSelection.a,c=manualDuplicateSelection.b;
    if(!a||!c){alert("Sélectionne les deux profils avant l’enregistrement.");return;}
    if(String(a.id)===String(c.id)){alert("Choisis deux profils différents.");return;}
    var pairs=Array.isArray(siteDataExtra.manualRunnerDuplicates)?siteDataExtra.manualRunnerDuplicates:[];
    var exists=pairs.some(function(p){return (String(p.a)===String(a.id)&&String(p.b)===String(c.id))||(String(p.a)===String(c.id)&&String(p.b)===String(a.id));});
    if(exists){alert("Ce rapprochement existe déjà.");return;}
    siteDataExtra.manualRunnerDuplicates=pairs.concat([{a:a.id,b:c.id,createdAt:new Date().toISOString()}]);
    manualDuplicateSelection={a:null,b:null};save();render();return;
  }
  if(b.dataset.act==="dupmanualremove"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var idx=Number(b.dataset.index),list=Array.isArray(siteDataExtra.manualRunnerDuplicates)?siteDataExtra.manualRunnerDuplicates:[];
    if(!Number.isInteger(idx)||idx<0||idx>=list.length)return;
    if(!confirm("Retirer ce rapprochement manuel ? Les profils et leurs résultats ne seront pas modifiés."))return;
    list.splice(idx,1);siteDataExtra.manualRunnerDuplicates=list;save();render();
  }
});

document.addEventListener("click",function(e){
  var b=e.target.closest("[data-act]");if(!b)return;var a=b.dataset.act,v=b.dataset.v;

  if(a==="newsedit"){
    // Fusionner les deux sources et retenir la version la plus complète de l'article.
    var candidates=(Array.isArray(siteDataExtra.editorialNews)?siteDataExtra.editorialNews:[]).concat(Array.isArray(editorialNewsAdminCache)?editorialNewsAdminCache:[]).filter(function(x){return x&&String(x.slug||"")===String(v||"");});
    if(!candidates.length){alert("Article introuvable. Recharge la rubrique Actualités puis réessaie.");return;}
    function newsParagraphList(x){
      var p=x&&x.paragraphs;
      if(Array.isArray(p))return p.map(function(t){return typeof t==="string"?t:(t&&String(t.text||t.content||""));}).filter(Boolean);
      if(typeof p==="string")return p.split(/\n\s*\n/).map(function(t){return t.trim();}).filter(Boolean);
      var legacy=x&&(x.content||x.body||x.text);
      if(typeof legacy==="string"&&legacy.trim())return legacy.split(/\n\s*\n/).map(function(t){return t.trim();}).filter(Boolean);
      return [];
    }
    candidates.sort(function(x,y){
      var xp=newsParagraphList(x).join("").length,yp=newsParagraphList(y).join("").length;
      return yp-xp;
    });
    var item=Object.assign({},candidates[0]);
    candidates.slice(1).forEach(function(x){
      ["title","date","department","description","image","imageAlt","sources","published"].forEach(function(k){if((item[k]===undefined||item[k]===null||item[k]==="")&&x[k]!==undefined)item[k]=x[k];});
    });
    var fields={"news-original-slug":item.slug||"","news-title":item.title||"","news-slug":item.slug||"","news-date":item.date||"","news-dept":item.department||"Sarthe","news-description":item.description||"","news-paragraphs":newsParagraphList(item).join("\n\n"),"news-image":item.image||"","news-sources":(Array.isArray(item.sources)?item.sources:[]).map(function(src){return (src.label||"Source")+" | "+(src.url||"");}).join("\n")};
    Object.keys(fields).forEach(function(id){var el=document.getElementById(id);if(el)el.value=fields[id];});
    newsUploadedImageUrl=item.image||"";
    var publishedField=document.getElementById("news-published");if(publishedField)publishedField.checked=item.published!==false;
    var editHeading=document.getElementById("news-form-title");if(editHeading){editHeading.textContent="Modifier : "+(item.title||item.slug);editHeading.scrollIntoView({behavior:"smooth",block:"start"});}
    var titleField=document.getElementById("news-title");if(titleField){setTimeout(function(){titleField.focus();},350);}
    if(!newsParagraphList(item).length)alert("Attention : aucun paragraphe n'a été récupéré pour cet article. Ne l'enregistre pas avant vérification.");
    return;
  }
  if(a==="newsclear"){
    ["news-original-slug","news-title","news-slug","news-description","news-paragraphs","news-image","news-sources"].forEach(function(id){var el=document.getElementById(id);if(el)el.value="";});newsUploadedImageUrl="";
    document.getElementById("news-date").value=new Date().toISOString().slice(0,10);document.getElementById("news-published").checked=true;document.getElementById("news-form-title").textContent="Ajouter une actualité";return;
  }
  if(a==="newsdelete"){
    if(!confirm("Supprimer définitivement cet article ?"))return;
    siteDataExtra.editorialNews=(siteDataExtra.editorialNews||[]).filter(function(x){return x.slug!==v;});if(editorialNewsAdminCache.some(function(x){return x.slug===v;})){siteDataExtra.editorialNewsDeleted=Array.from(new Set((siteDataExtra.editorialNewsDeleted||[]).concat([v])));}save();render();return;
  }
  if(a==="newssave"){
    if(!S.admin||!authUser||authUser.id!==ADMIN_AUTH_USER_ID){alert("Action réservée à l’administrateur.");return;}
    var title=document.getElementById("news-title").value.trim(),slug=document.getElementById("news-slug").value.trim().toLowerCase().replace(/[^a-z0-9-]+/g,"-").replace(/^-+|-+$/g,""),date=document.getElementById("news-date").value,description=document.getElementById("news-description").value.trim(),paragraphs=document.getElementById("news-paragraphs").value.split(/\n\s*\n/).map(function(x){return x.trim();}).filter(Boolean),image=(document.getElementById("news-image").value.trim()||newsUploadedImageUrl),sources=document.getElementById("news-sources").value.split(/\r?\n/).map(function(line){var p=line.split("|");return {label:(p.shift()||"").trim(),url:p.join("|").trim()};}).filter(function(s){return s.label&&/^https:\/\//i.test(s.url);}),original=document.getElementById("news-original-slug").value;
    if(!title||!slug||!date||!description||!paragraphs.length){alert("Complète le titre, l’adresse, la date, le résumé et au moins un paragraphe.");return;}
    if(image&&!/^https:\/\//i.test(image)){alert("L’adresse de la photo doit commencer par https://.");return;}
    var list=Array.isArray(siteDataExtra.editorialNews)?siteDataExtra.editorialNews.slice():[];
    var record={slug:slug,date:date,department:document.getElementById("news-dept").value,title:title,description:description,paragraphs:paragraphs,sources:sources,image:image||"",imageAlt:title,published:document.getElementById("news-published").checked};
    if(original)list=list.filter(function(x){return x.slug!==original;});
    if(list.some(function(x){return x.slug===slug;})){alert("Cette adresse d’article existe déjà.");return;}
    list.push(record);siteDataExtra.editorialNews=list;
    var status=document.getElementById("news-admin-status");if(status)status.textContent="Enregistrement Supabase en cours…";
    save();render();return;
  }

  if(a==="racepage"){
    S.raceResultsPage=Math.max(1,Number(v)||1);
    var list=document.getElementById("race-result-list"),course=S.races.filter(function(c){return String(c.id)===String(S.open);})[0];
    if(list&&course){var by={};S.runners.forEach(function(r){by[r.id]=r;});function fmt(t){var h=Math.floor(t/3600),m=Math.floor(t%3600/60),sec=Math.round(t%60);if(sec===60){sec=0;m++;}return h+":"+String(m).padStart(2,"0")+":"+String(sec).padStart(2,"0");}list.innerHTML=raceResultsBody(course,by,fmt);}
    return;
  }
  if(a==='adminentry'){
    if(!(authUser&&authUser.id===ADMIN_AUTH_USER_ID&&linkedRunner)){return;}
    if(S.admin){adminModeExplicit=false;S.admin=false;adminLoginRequested=false;S.view='me';render();window.scrollTo(0,0);}
    else if(authUser&&authUser.id===ADMIN_AUTH_USER_ID){adminModeExplicit=true;S.admin=true;adminLoginRequested=false;S.view='races';render();window.scrollTo(0,0);}else{adminLoginRequested=true;S.view='races';msg.adm='';render();window.scrollTo(0,0);setTimeout(function(){var field=document.getElementById('admemail');if(field)field.focus();},0);}
    return;
  }
  if(a==='upcomingdept'){window.upcomingDept=v;render();return;}
  if(a==='selectexistingrace'){var courseName=document.getElementById('cn'),courseSearch=document.getElementById('cex'),courseChoices=document.getElementById('cexresults');if(courseName)courseName.value=v;if(courseSearch)courseSearch.value=v;if(courseChoices)courseChoices.hidden=true;return;}
  if(a==='racedepartment'){window.raceDept=v;window.raceListLimit=30;render();return;}
  if(a==='home-racedepartment'){window.raceDept=v;window.raceListLimit=30;S.open=null;S.view='races';S.publicProfile=null;render();window.scrollTo(0,0);return;}
  if(a==='loadmoreraces'){window.raceListLimit=Math.max(30,Number(v)||30);var y=window.scrollY||0;render();requestAnimationFrame(function(){window.scrollTo(0,y);});return;}
  if(a==='homerace'){
    var targetRace=S.races.filter(function(c){return String(c.id)===String(v);})[0];
    if(targetRace){
      S.open=targetRace.id;
      var targetDept=raceDepartment(targetRace);
      window.raceDept=targetDept==='Non renseigné'?'Tous':targetDept;
      window.raceListLimit=100000;
    }else{
      S.open=null;
      window.raceDept='Tous';
      window.raceListLimit=30;
    }
    S.view='races';S.publicProfile=null;render();window.scrollTo(0,0);return;
  }
  if(a==='org_signup'||a==='org_login'){
    (async function(){
      try{
        var emailField=document.getElementById('orgemail'),passwordField=document.getElementById('orgpassword');
        var email=(emailField&&emailField.value||'').trim(),password=passwordField&&passwordField.value||'';
        if(!email||!password)throw new Error('Indique ton adresse e-mail et ton mot de passe.');
        if(a==='org_signup'){
          if(password.length<8)throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
          var created=await sb.auth.signUp({email:email,password:password,options:{data:{account_type:'organizer'}}});
          if(created.error)throw created.error;
          if(created.data.session){rememberDailyLogin();await refreshRunnerAuth();msg.organizerAuth='Compte organisateur créé. Tu peux maintenant publier une course.';}
          else{msg.organizerAuth='Compte créé. Consulte ta boîte e-mail pour confirmer l’adresse, puis reviens ici pour te connecter.';}
        }else{
          var logged=await sb.auth.signInWithPassword({email:email,password:password});
          if(logged.error)throw logged.error;
          rememberDailyLogin();await refreshRunnerAuth();accountPopoverOpen=false;msg.organizerAuth='Connexion organisateur réussie.';
        }
        S.view='organizer';render();window.scrollTo(0,0);
      }catch(err){msg.organizerAuth='Connexion impossible : '+(err.message||'erreur Supabase');S.view='organizer';render();}
    })();return;
  }
  if(a==='org_logout'){
    (async function(){await sb.auth.signOut();try{localStorage.removeItem('elo-course-auth-day')}catch(e){}authUser=null;linkedRunner=null;pendingRunner=null;accountPopoverOpen=false;msg.organizerAuth='Déconnexion effectuée.';S.view='organizer';render();window.scrollTo(0,0);})();return;
  }
  if(a==='publishupcoming'){
    (async function(){try{
      if(!authUser)throw new Error('Connecte-toi avant de publier une course.');
      var termsAccepted=document.getElementById('orgterms').checked;var row={user_id:authUser.id,organization_name:document.getElementById('orgname').value.trim(),contact_name:document.getElementById('orgcontact').value.trim(),contact_email:document.getElementById('orgemail').value.trim(),race_name:document.getElementById('orgrace').value.trim(),race_date:document.getElementById('orgdate').value,department:document.getElementById('orgdept').value,discipline:document.getElementById('orgdiscipline').value,distance:document.getElementById('orgdistance').value.trim()||null,location:document.getElementById('orglocation').value.trim()||null,registration_url:document.getElementById('orgwebsite').value.trim()||null,description:document.getElementById('orgmessage').value.trim()||null,is_published:true};
      if(!row.organization_name||!row.contact_name||!row.contact_email||!row.race_name||!row.race_date||!row.department||!row.discipline)throw new Error('Renseigne tous les champs obligatoires, y compris la discipline.');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.contact_email))throw new Error('Adresse e-mail de contact invalide.');if(!termsAccepted)throw new Error('Tu dois lire et accepter les Conditions générales d’utilisation avant de publier.');row.organizer_terms_accepted_at=new Date().toISOString();row.organizer_terms_version='2026-11-19-organisateur-v2';if(['Maine-et-Loire','Mayenne','Sarthe'].indexOf(row.department)<0)throw new Error('Seules les courses du Maine-et-Loire, de la Mayenne et de la Sarthe peuvent être publiées.');
      if(row.race_date<new Date().toISOString().slice(0,10))throw new Error('La date de la course doit être aujourd’hui ou dans le futur.');
      if(row.registration_url&&!/^https:\/\//i.test(row.registration_url))throw new Error('Le lien d’inscription doit commencer par https://.');
      var posterInput=document.getElementById('orgposter'),posterFile=posterInput&&posterInput.files&&posterInput.files[0];
      if(posterFile&&(!/^image\/(jpeg|png|webp)$/.test(posterFile.type)||posterFile.size>5*1024*1024))throw new Error('Choisis une image JPG, PNG ou WebP de 5 Mo maximum.');
      var editId=b.dataset.v,query;
      if(editId){query=await sb.from('elo_upcoming_courses').update(row).eq('id',editId).eq('user_id',authUser.id).select().single();}
      else {query=await sb.from('elo_upcoming_courses').insert(row).select().single();}
      if(query.error)throw query.error;
      var savedCourse=query.data;
      window.editingUpcoming=savedCourse.id;
      var savedIndex=upcomingCourses.findIndex(function(x){return x.id===savedCourse.id;});if(savedIndex>=0)upcomingCourses[savedIndex]=savedCourse;else upcomingCourses.push(savedCourse);
      if(posterFile){
        var posterExt=posterFile.type==='image/png'?'png':posterFile.type==='image/webp'?'webp':'jpg';
        var posterPath=savedCourse.id+'/'+authUser.id+'/'+Date.now()+'.'+posterExt;
        var posterUpload=await sb.storage.from('elo-upcoming-posters').upload(posterPath,posterFile,{cacheControl:'3600',contentType:posterFile.type,upsert:false});
        if(posterUpload.error)throw new Error('La course est enregistrée, mais l’affiche n’a pas pu être envoyée : '+posterUpload.error.message+'. Tu peux réessayer en modifiant la course.');
        var posterUrl=sb.storage.from('elo-upcoming-posters').getPublicUrl(posterPath).data.publicUrl;
        var posterSave=await sb.from('elo_upcoming_courses').update({poster_url:posterUrl}).eq('id',savedCourse.id).eq('user_id',authUser.id).select().single();
        if(posterSave.error)throw new Error('La course est enregistrée, mais le lien de l’affiche n’a pas pu être enregistré : '+posterSave.error.message+'. Tu peux réessayer en modifiant la course.');
        savedCourse=posterSave.data;
      }
      var idx=upcomingCourses.findIndex(function(x){return x.id===savedCourse.id;});if(idx>=0)upcomingCourses[idx]=savedCourse;else upcomingCourses.push(savedCourse);
      window.editingUpcoming=null;msg.organizer=posterFile?'Course publiée avec son affiche sur ELO COURSE !':'Course publiée immédiatement sur ELO COURSE !';S.view='upcoming';render();window.scrollTo(0,0);
    }catch(err){msg.organizer='Publication impossible : '+(err.message||'erreur Supabase')+'. Vérifie que les migrations SQL fournies avec cette archive ont été exécutées.';render();}})();return;
  }
  if(a==='editupcoming'){window.editingUpcoming=v;S.view='organizer';render();window.scrollTo(0,0);return;}
  if(a==='canceleditupcoming'){window.editingUpcoming=null;msg.organizer='';render();return;}
  if(a==='deleteupcoming'){
    if(!authUser||!confirm('Retirer cette course de la page publique ?'))return;
    (async function(){var q=await sb.from('elo_upcoming_courses').delete().eq('id',v).eq('user_id',authUser.id);if(q.error){msg.organizer='Suppression impossible : '+q.error.message;}else{upcomingCourses=upcomingCourses.filter(function(x){return x.id!==v});msg.organizer='Course retirée de la publication.';}render();})();return;
  }
  if(a==='deleteupcomingAdmin'){if(!S.admin||!confirm('Retirer définitivement cette annonce de la page publique ?'))return;(async function(){var q=await sb.from('elo_upcoming_courses').delete().eq('id',v);if(q.error){alert('Suppression impossible : '+q.error.message);}else{upcomingCourses=upcomingCourses.filter(function(x){return x.id!==v});render();}})();return;}
  if(a==='history'){alert('Historique ELO COURSE\n\nVersion 0.9.18 — 20 novembre 2026\n• Résultats de chaque course affichés par pages de 100, avec accès début/précédent/suivant/fin et saut direct vers une page.\n• Recherche d’un coureur par nom, prénom ou rang dans les résultats d’une course.\n• Résultats affichés dans l’ordre numérique des rangs, sans modifier les données importées ni recalculer les ELO.\n• Reconnaissance élargie des catégories M1 à M10 lorsque le sexe est indiqué séparément.\n\nVersion 0.9.16 — 20 novembre 2026\n• Progression ELO recalculée dans l’ordre chronologique des courses ; chaque point du graphique affiche sa date et sa valeur au survol.\n• Partage individuel ajouté à chaque résultat de l’historique du profil.\n• Compteurs séparés entre profils uniques et coureurs réellement classés, pour rendre visible l’écart à analyser.\n\n• Accueil réorganisé avec accès directs, dernières courses et compteurs de coureurs uniques, courses et résultats.\n• Connexion administrateur réservée au compte coureur autorisé ; le retour en mode coureur conserve la session pour permettre une reconnexion.\n• Suppression d’un résultat ciblée sur sa ligne exacte, sans supprimer les autres résultats du même coureur.\n• Classement officiel accessible dès la première course, avec un ELO qui se précise au fil des participations.\n\nÉvolutions précédentes : courses à venir publiées directement par les organisateurs, profils coureurs et inscription sécurisée, classement officiel dès la première course.');return;}
  if(a==='testPreview'){S.testPreview=v==='organizer'?'organizer':'runner';accountPopoverOpen=false;S.view='rank';render();window.scrollTo(0,0);return;}
  if(a==='closeTestPreview'){S.testPreview=null;render();return;}
  if(a==='testOrganizerPublish'){var m=document.getElementById('testorgmsg');if(m)m.textContent='Simulation réussie : la course apparaîtrait dans Courses à venir. Rien n’a été publié.';return;}
  if(a==='toggleAccountPanel'){accountPopoverOpen=true;accountMode=v==='login'?'login':'signup';window.selectedRunnerLink=null;var accountPop=document.getElementById('accountpopover');if(accountPop){accountPop.hidden=false;accountPop.innerHTML=accountPanelHTML();if(accountMode==='signup'){refreshReferralUsage();var referralInput=document.getElementById('signupreferral');if(referralInput&&!referralInput.dataset.usageBound){referralInput.dataset.usageBound='1';referralInput.addEventListener('input',refreshReferralUsage);}}}return;}
  if(a==='shareRecord'){shareRecordCard(v,b.dataset.dist||'');return;}
  if(a==='shareRaceResult'){shareRaceResultCard(v,b.dataset.race||'');return;}
  if(a==='shareRace'){var raceToShare=S.races.filter(function(c){return c.id===v})[0];shareRace(raceToShare);return;}
  if(a==='copyReferralCode'){if(!authUser||!referralCode){alert('Ton code de parrainage n’est pas encore disponible.');return;}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(referralCode).then(function(){alert('Code de parrainage copié !');}).catch(function(){prompt('Copie ton code de parrainage :',referralCode);});}else{prompt('Copie ton code de parrainage :',referralCode);}return;}
  if(a==='copyReferralLink'){if(!authUser||!referralCode){alert('Ton code de parrainage n’est pas encore disponible.');return;}var referralUrl='https://elo-course.eu/?parrain='+encodeURIComponent(referralCode);if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(referralUrl).then(function(){alert('Lien de parrainage copié ! Tu peux l’envoyer à tes amis.');}).catch(function(){prompt('Copie ton lien de parrainage :',referralUrl);});}else{prompt('Copie ton lien de parrainage :',referralUrl);}return;}if(a==='closeAccountPanel'){accountPopoverOpen=false;render();return;}
  if(a==='accountMode'){accountMode=v==='login'?'login':'signup';window.selectedRunnerLink=null;render();return;}
  if(a==='selectrunnerlink'){window.selectedRunnerLink=v;var r=S.runners.filter(function(x){return x.id===v})[0],inp=document.getElementById('runnersearch'),box=document.getElementById('runnersearchresults');if(inp&&r)inp.value=r.name;if(box)box.innerHTML=r?'<div class="account-step done"><strong>Fiche sélectionnée : '+esc(r.name)+'</strong><span class="step-check">✓</span></div><button type="button" class="ghost" data-act="clear_runner_selection">Changer de fiche</button>':'';}
  else if(a==='clear_runner_selection'){window.selectedRunnerLink=null;var inp=document.getElementById('runnersearch'),box=document.getElementById('runnersearchresults');if(inp)inp.value='';if(box)box.innerHTML='<p class="meta">Recherche annulée. Tape le nom du coureur.</p>';}
  else if(a==="load-home-latest-races"){
     var latestHost=document.getElementById("home-latest-races");
     if(!latestHost||latestHost.dataset.loading==="1")return;
     latestHost.dataset.loading="1";
     latestHost.innerHTML='<p class="meta">Chargement des dernières courses…</p>';
     (async function(){
       try{
         var response=await fetch("/api/home-latest-races",{headers:{accept:"application/json"}});
         if(!response.ok)throw new Error("HTTP "+response.status);
         var latest=await response.json();
         if(!Array.isArray(latest))throw new Error("Réponse invalide");
         if(!latest.length){latestHost.innerHTML='<p class="meta">Aucune course récente à afficher.</p>';return;}
         latestHost.innerHTML='<div class="home-latest gem-latest">'+latest.map(function(race){
           var eventDate=race.date?new Date(race.date+"T12:00:00").toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"}):"Date non précisée";
           var importDate=race.importedAt?new Date(race.importedAt).toLocaleDateString("fr-FR",{day:"2-digit",month:"short",year:"numeric"}):"";
           return '<div class="card gem-race-card"><div class="gem-race-date">Course : '+esc(eventDate)+(importDate?' · Intégrée le '+esc(importDate):'')+'</div><strong>'+esc(race.name)+'</strong><p class="meta">'+esc(race.dist||"Distance non précisée")+' · '+Number(race.resultsCount||0).toLocaleString("fr-FR")+' résultats</p><a class="ghost" href="/course/'+encodeURIComponent(String(race.id))+'">Consulter les résultats →</a></div>';
         }).join('')+'</div>';
       }catch(error){
         latestHost.innerHTML='<p class="msg">Les dernières courses ne sont pas disponibles pour le moment. <button class="ghost" type="button" data-act="load-home-latest-races">Réessayer</button></p>';
       }finally{latestHost.dataset.loading="0";}
     })();
     return;
   }
  else if(a==="view"){if(b.classList&&b.classList.contains("home-shortcut")){document.querySelectorAll(".home-shortcut").forEach(function(button){button.classList.remove("is-selected");button.setAttribute("aria-pressed","false");});b.classList.add("is-selected");b.setAttribute("aria-pressed","true");}S.testPreview=null;S.publicProfile=null;if(v==="races"&&S.view!=="races"){}render2(v);if(v==="upcoming")loadUpcomingCourses();}
  else if(a==="publicprofile"){accountPopoverOpen=false;S.publicProfile=v;S.view="rank";savePrefs();render();window.scrollTo(0,0)}
  else if(a==="backrank"){S.publicProfile=null;S.view="rank";render();window.scrollTo(0,0)}
  else if(a==="duelRunner"){var profileId=v,searchBox=b.closest(".pf-compare-search"),field=searchBox?searchBox.querySelector("input"):null;if(!field){var candidates=document.querySelectorAll("#duelRunnerSearch");field=candidates.length?candidates[candidates.length-1]:null;}var typed=String(field&&field.value||"").trim(),normalized=norm(typed).replace(/\s+/g," ").trim(),matches=S.runners.filter(function(x){if(isAnonymousRunnerName(x.name))return false;var label=duelRunnerSelectionLabel(x);return x.id!==profileId&&(norm(label).replace(/\s+/g," ").trim()===normalized||norm(runnerSelectionLabel(x)).replace(/\s+/g," ").trim()===normalized||norm(runnerDisplayName(x)).replace(/\s+/g," ").trim()===normalized);});if(!typed){alert("Saisis le nom du coureur à comparer.");if(field)field.focus();return;}if(!matches.length){alert("Aucun coureur trouvé avec ce nom : "+typed+". Vérifie l’orthographe ou sélectionne une proposition.");if(field)field.focus();return;}if(matches.length>1){alert("Plusieurs coureurs portent ce nom. Affine la recherche.");if(field)field.focus();return;}S.profileDuelOpponentByRunner=S.profileDuelOpponentByRunner||{};S.profileDuelOpponentByRunner[profileId]=matches[0].id;S.profileTab="duel";render();}
  else if(a==="profiletab"){if(["overview","records","races","duel","infos"].indexOf(v)>=0){S.profileTab=v;render();}}
  else if(a==="shareStory"){openEloStory(v);}
  else if(a==="shareProfile"){var runnerToShare=S.runners.filter(function(x){return x.id===v})[0];if(runnerToShare){var profileUrl=window.location.href.split("#")[0]+"#profil="+encodeURIComponent(v),shareText="Découvre le profil de "+runnerToShare.name+" sur ELO COURSE.";if(navigator.share){navigator.share({title:"Profil ELO COURSE — "+runnerToShare.name,text:shareText,url:profileUrl}).catch(function(err){if(err&&err.name!=="AbortError")alert("Le partage n’a pas pu être ouvert. Tu peux copier ce lien : "+profileUrl);});}else if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(profileUrl).then(function(){alert("Lien du profil copié. Tu peux le partager !");}).catch(function(){prompt("Copie le lien du profil :",profileUrl);});}else{prompt("Copie le lien du profil :",profileUrl);}}}
  else if(a==="togglelike"){
    (async function(){
      try{
        if(!authUser||!linkedRunner)throw new Error('Connecte-toi avec un compte coureur validé pour aimer un profil.');
        var likeResult=await sb.rpc('runner_profile_toggle_like',{p_target_runner_id:v});
        if(likeResult.error)throw likeResult.error;
        if(likeResult.data&&likeResult.data.awarded)msg.runnerAccount='❤️ Un J’aime reçu : +1 ELOCOIN ajouté au portefeuille !';
        var wallet=await sb.from('elocoins_wallets').select('balance').eq('user_id',authUser.id).maybeSingle();
        if(!wallet.error&&wallet.data)elocoinsBalance=Number(wallet.data.balance)||0;
        await loadSocial(v);
        render();
      }catch(err){alert('Impossible de modifier le J’aime : '+(err.message||'erreur Supabase'));}
    })();
  }
  else if(a==="dist"){S.publicProfile=null;S.dist=v;S.rankPage=1;savePrefs();render()}
  else if(a==="rankclass"){S.publicProfile=null;S.rankClass=v;S.rankPage=1;S.catSel="";S.q="";savePrefs();render()}
  else if(a==="rankmode"){S.rankMode=v==="cat"?"cat":"all";S.catSel="";S.rankPage=1;S.q="";savePrefs();render()}
  else if(a==="catsel"){if(/^[HF]\|(?:CA|JU|ES|SE|M(?:[0-9]|10))$/.test(v)){S.catSel=v;S.rankPage=1;S.q="";savePrefs();render()}}
  else if(a==="catback"){S.catSel="";S.rankPage=1;S.q="";savePrefs();render()}
  else if(a==="rankpage"){S.rankPage=Math.max(1,Number(v)||1);render();window.scrollTo(0,0)}
  else if(a==="demo"){demo();save(true);render()}
  else if(a==="savedaterace"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var dateCourse=S.races.filter(function(c){return c.id===v})[0],dateInput=document.getElementById("quick-race-date-"+v),dateValue=dateInput?dateInput.value:"";
    if(!dateCourse){alert("Course introuvable.");return;}
    if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(dateValue)||Number.isNaN(new Date(dateValue+"T12:00:00").getTime())){alert("Indique une date de course valide.");return;}
    dateCourse.date=dateValue;save(true);msg.race="Date de la course mise à jour. Les résultats et les coureurs ont été conservés.";render();
  }
  else if(a==="delrace"){if(!S.admin){alert("Action réservée à l’administrateur.");return;}var raceToDelete=S.races.filter(function(c){return c.id===v})[0];if(!raceToDelete)return;if(!confirm("Supprimer uniquement la distance « "+(raceToDelete.dist||"distance non précisée")+" » de "+(raceToDelete.event||raceToDelete.name)+" ?\\n\\nLes autres distances du même événement seront conservées. Cette suppression sera enregistrée sur le serveur."))return;S.races=S.races.filter(function(c){return c.id!==v});if(S.open===v)S.open=null;save(true);render();}
  else if(a==="delrunner"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var runner=S.runners.filter(function(x){return x.id===v})[0];if(!runner)return;
    var count=S.races.reduce(function(n,c){return n+c.results.filter(function(x){return x.id===v}).length},0);
    if(!confirm("Placer dans la corbeille le profil de "+runner.name+" ?\n\n"+count+" résultat(s) seront conservés et pourront être restaurés."))return;
    S.trash=Array.isArray(S.trash)?S.trash:[];
    if(S.trash.some(function(x){return x.id===v})){alert("Ce profil est déjà dans la corbeille.");return;}
    var savedResults=[];S.races.forEach(function(c){c.results.forEach(function(x){if(x.id===v)savedResults.push({raceId:c.id,result:Object.assign({},x)});});c.results=c.results.filter(function(x){return x.id!==v});});
    S.trash.push({id:v,runner:Object.assign({},runner),results:savedResults,likes:S.likes?S.likes[v]:undefined,liked:S.liked?S.liked[v]:undefined,deletedAt:new Date().toISOString()});
    S.runners=S.runners.filter(function(x){return x.id!==v});
    if(S.likes)delete S.likes[v];if(S.liked)delete S.liked[v];
    if(S.me===v)S.me=null;if(S.publicProfile===v)S.publicProfile=null;
    S.rankPage=1;save();msg.sync="Profil de "+runner.name+" placé dans la corbeille. Ses "+count+" résultat(s) sont conservés.";S.view="races";render();window.scrollTo(0,0);
  }
  else if(a==="restorerunner"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var item=(S.trash||[]).filter(function(x){return x.id===v})[0];if(!item)return;
    if(S.runners.some(function(x){return x.id===v})){alert("Ce coureur existe déjà dans la base active.");return;}
    S.runners.push(item.runner);
    (item.results||[]).forEach(function(saved){var race=S.races.filter(function(c){return c.id===saved.raceId})[0];if(race&&!race.results.some(function(x){return x.id===v}))race.results.push(saved.result);});
    S.likes=S.likes||{};S.liked=S.liked||{};if(item.likes!==undefined)S.likes[v]=item.likes;if(item.liked!==undefined)S.liked[v]=item.liked;
    S.trash=S.trash.filter(function(x){return x.id!==v});save(true);msg.sync="Profil de "+(item.runner.name||'ce coureur')+" restauré avec ses résultats conservés.";render();
  }
  else if(a==="purgerunner"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var item=(S.trash||[]).filter(function(x){return x.id===v})[0];if(!item)return;
    var name=(item.runner&&item.runner.name)||'ce coureur',count=(item.results||[]).length;
    if(!confirm("PREMIÈRE CONFIRMATION\n\nSupprimer définitivement le profil de "+name+" et ses "+count+" résultat(s) conservés ?"))return;
    var typed=prompt("SECONDE CONFIRMATION\n\nPour confirmer la suppression définitive de "+name+", saisis exactement : SUPPRIMER");
    if(typed!=="SUPPRIMER"){alert("Suppression définitive annulée.");return;}
    S.trash=S.trash.filter(function(x){return x.id!==v});save();msg.sync="Le profil de "+name+" a été supprimé définitivement de la corbeille.";render();
  }
  else if(a==="purgetrash"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var trashItems=Array.isArray(S.trash)?S.trash:[];
    if(!trashItems.length){alert("La corbeille est déjà vide.");return;}
    var trashProfiles=trashItems.length,trashResults=trashItems.reduce(function(n,item){return n+(Array.isArray(item.results)?item.results.length:0)},0);
    if(!confirm("PREMIÈRE CONFIRMATION\\n\\nVider entièrement la corbeille ?\\n\\n"+trashProfiles+" profil(s) et "+trashResults+" résultat(s) conservé(s) seront supprimés définitivement. Cette action est irréversible."))return;
    var typed=prompt("SECONDE CONFIRMATION\\n\\nPour confirmer, saisis exactement : VIDER LA CORBEILLE");
    if(typed!=="VIDER LA CORBEILLE"){alert("Vidage de la corbeille annulé.");return;}
    S.trash=[];save();msg.sync="Corbeille entièrement vidée : "+trashProfiles+" profil(s) et "+trashResults+" résultat(s) supprimés définitivement.";render();
  }
  else if(a==="resolvepending"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var courseId=b.dataset.course,resultId=b.dataset.result,course=S.races.filter(function(c){return c.id===courseId})[0];
    if(!course||!resultId)return;
    var pending=course.results.filter(function(x){return x.pending&&x.pendingKey===resultId})[0];if(!pending)return;
    var query=prompt("Associer « "+(pending.pendingName||"ce coureur")+" » à une fiche existante.\n\nTape le nom ou le prénom du coureur à rechercher :",pending.pendingName||"");
    if(!query)return;
    var terms=norm(query).trim().split(/\s+/).filter(Boolean);
    if(!terms.length)return;
    var found=S.runners.filter(function(r){var words=norm(r.name).trim().split(/\s+/).filter(Boolean);return terms.every(function(t){return words.some(function(w){return w.indexOf(t)>=0;});});});
    found.sort(function(a,b){return norm(a.name).localeCompare(norm(b.name),"fr");});
    if(!found.length){alert("Aucune fiche trouvée. Le résultat reste en attente, sans modification.");return;}
    found=found.slice(0,30);
    loadCitiesFor(found.map(function(r){return r.id})).then(function(cities){
      var choices=found.map(function(r,i){return (i+1)+". "+r.name+" · "+(r.cat||"catégorie ?")+" · "+(cities[r.id]||((runnerDetails[r.id]||{}).city)||"ville non renseignée");}).join("\n");
      var choice=prompt("Ville du résultat : "+(pending.pendingCity||"non renseignée")+"\n\nChoisis le numéro de la bonne fiche :\n\n"+choices,"1");
      var index=Number(choice)-1;if(choice===null||!Number.isInteger(index)||index<0||index>=found.length){alert("Association annulée. Le résultat reste en attente.");return;}
      var selected=found[index];
      if(course.results.some(function(x){return x.id===selected.id;})){alert("Cette fiche possède déjà un résultat dans cette course. Aucun doublon n’a été créé.");return;}
      pending.id=selected.id;delete pending.pending;delete pending.pendingKey;delete pending.pendingName;delete pending.pendingCity;delete pending.reason;
      save(true);msg.race="Résultat de "+selected.name+" associé à sa fiche. Aucun autre résultat ni point ELO n’a été modifié manuellement.";render();
    });
  }
  else if(a==="reassignresult"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    (function(){
      var courseId=b.dataset.course,resultId=b.dataset.result;
      var course=S.races.find(function(c){return String(c.id)===String(courseId);});
      var result=course&&(course.results||[]).find(function(x){return String(x.id)===String(resultId);});
      if(!result)return;
      var current=S.runners.find(function(x){return String(x.id)===String(resultId);});
      var old=document.getElementById("elo-reassign-picker");if(old)old.remove();
      var modal=document.createElement("div");modal.id="elo-reassign-picker";
      modal.style.cssText="position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:16px";
      modal.innerHTML='<section style="width:min(560px,100%);max-height:85vh;overflow:auto;background:#102033;color:#f4f7fa;border:1px solid #456078;border-radius:16px;padding:18px;box-shadow:0 20px 70px #0009"><h2 style="margin:0 0 6px;font-size:20px">Réattribuer ce résultat</h2><p style="margin:0 0 12px;color:#b8c7d5">Actuellement attribué à : <strong>'+esc(current?runnerDisplayName(current):resultId)+'</strong></p><label for="elo-reassign-search" style="display:block;margin-bottom:6px;font-weight:700">Rechercher le coureur par nom ou prénom</label><input id="elo-reassign-search" type="search" autocomplete="off" placeholder="Ex. Mickaël Lamy" style="display:block;width:100%;box-sizing:border-box;padding:13px;border:1px solid #607b92;border-radius:9px;background:#071522;color:#fff;font-size:16px"><p id="elo-reassign-count" style="color:#b8c7d5;font-size:12px;margin:8px 0">Commence à taper pour afficher les fiches correspondantes.</p><div id="elo-reassign-results" style="display:grid;gap:7px"></div><button type="button" id="elo-reassign-cancel" class="ghost" style="margin-top:14px;width:100%;padding:11px">Annuler</button></section>';
      document.body.appendChild(modal);
      var input=modal.querySelector("#elo-reassign-search"),list=modal.querySelector("#elo-reassign-results"),count=modal.querySelector("#elo-reassign-count");
      function close(){modal.remove();}
      modal.querySelector("#elo-reassign-cancel").addEventListener("click",close);
      modal.addEventListener("click",function(ev){if(ev.target===modal)close();});
      function showMatches(){
        var terms=norm(input.value).trim().split(/\s+/).filter(Boolean);
        list.innerHTML="";
        if(!terms.length){count.textContent="Commence à taper pour afficher les fiches correspondantes.";return;}
        if(terms.join("").length<2){count.textContent="Tape au moins 2 caractères.";return;}
        var found=S.runners.filter(function(r){
          if(!r||r.id==null||isAnonymousRunnerName(r.name))return false;
          var words=norm(runnerDisplayName(r)).trim().split(/\s+/).filter(Boolean);
          return terms.every(function(t){return words.some(function(word){return word.indexOf(t)>=0;});});
        }).sort(function(x,y){return runnerDisplayName(x).localeCompare(runnerDisplayName(y),"fr");}).slice(0,40);
        count.textContent=found.length?found.length+" fiche(s) trouvée(s) — vérifie le club et la catégorie.":"Aucun coureur trouvé.";
        found.forEach(function(r){
          var city=(runnerDetails[r.id]||{}).city||"";
          var label=[runnerDisplayName(r),r.club||r.team||"Club non renseigné",r.cat||"Catégorie inconnue",city].filter(Boolean).join(" · ");
          var button=document.createElement("button");button.type="button";button.className="ghost";button.style.cssText="display:block;width:100%;text-align:left;white-space:normal;writing-mode:horizontal-tb;padding:11px;border:1px solid #38536a;border-radius:9px";
          button.textContent=label;
          button.addEventListener("click",function(){
            if(String(r.id)!==String(resultId)&&(course.results||[]).some(function(x){return String(x.id)===String(r.id);})){alert("Cette fiche possède déjà un résultat dans cette course. Aucun doublon créé.");return;}
            if(!confirm("Réattribuer le résultat à "+label+" ? Le temps et le classement seront conservés."))return;
            result.id=r.id;save(true);msg.race="Résultat réattribué vers "+runnerDisplayName(r)+". Le temps et le classement de course sont conservés.";close();render();
          });
          list.appendChild(button);
        });
      }
      input.addEventListener("input",showMatches);
      input.focus();
    })();
  }
  else if(a==="deleteimportbatch"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var batchCourse=S.races.find(function(x){return String(x.id)===String(b.dataset.course)}),batchId=b.dataset.batch;
    if(!batchCourse||!batchId)return;
    var batch=(batchCourse.importBatches||[]).find(function(x){return String(x.id)===String(batchId)});
    if(!batch)return;
    var batchCount=(batchCourse.results||[]).filter(function(x){return String(x.importBatchId||"")===String(batchId)}).length;
    if(!confirm("Annuler ce bloc de "+batchCount+" résultat(s) ?\n\nSeuls les résultats de cet import seront retirés. Les autres blocs, les résultats antérieurs et toutes les fiches coureurs seront conservés."))return;
    batchCourse.results=(batchCourse.results||[]).filter(function(x){return String(x.importBatchId||"")!==String(batchId)});
    batchCourse.importBatches=(batchCourse.importBatches||[]).filter(function(x){return String(x.id)!==String(batchId)});
    if(S.open===batchCourse.id)S.raceResultsPage=1;
    save(true);msg.race="Bloc d’import annulé : "+batchCount+" résultat(s) retiré(s). Les autres imports de la course ont été conservés.";render();
  }
  else if(a==="delresult"){
    if(!S.admin){alert("Action réservée à l’administrateur.");return;}
    var courseId=b.dataset.course,resultId=b.dataset.result||"",resultIndex=Number(b.dataset.resultIndex),course=S.races.filter(function(c){return c.id===courseId})[0];
    if(!course||!Number.isInteger(resultIndex)||resultIndex<0||resultIndex>=course.results.length)return;
    var selectedResult=course.results[resultIndex];
    if(String(selectedResult.id||selectedResult.pendingKey||"")!==String(resultId)){alert("La ligne sélectionnée a changé. Recharge la course avant de recommencer.");return;}
    if(!confirm("Supprimer uniquement cette ligne de résultat ? Le coureur restera dans ELO COURSE et ses autres résultats ne seront pas modifiés."))return;
    course.results.splice(resultIndex,1);
    save(true);msg.race="Une seule ligne de résultat a été supprimée de cette course.";render();
  }
  else if(a==="savecourse"){
    var course=S.races.filter(function(c){return c.id===v})[0],field=document.getElementById("edit-dist-"+v),newDist=field?field.value.trim().replace(/\s+/g," "):"",dateField=document.getElementById("edit-date-"+v),newDate=dateField?dateField.value:"";
    if(!course||!newDist){alert("Indique une distance valide, par exemple 11 km.");return}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(newDate)||Number.isNaN(new Date(newDate+"T12:00:00").getTime())){alert("Indique une date de course valide.");return}
    var eventField=document.getElementById("edit-event-"+v),newEvent=eventField?(eventField.value||"").trim().replace(/\s+/g," "):"";
    course.date=newDate;course.dist=newDist;course.event=newEvent;var cityField=document.getElementById("edit-city-"+v);if(cityField)course.city=cityField.value.trim();var providerField=document.getElementById('edit-provider-'+v);if(providerField)course.provider=providerField.value;var deptField=document.getElementById('edit-dept-'+v);if(deptField)course.department=deptField.value;var typeField=document.getElementById("edit-type-"+v);if(typeField)course.type=typeField.value;var urlField=document.getElementById("edit-url-"+v);if(urlField){var urlValue=urlField.value.trim();course.results_url=/^https:\/\//i.test(urlValue)?urlValue:"";}S.dist=newDist;save(true);msg.race="Course mise à jour. Les résultats et les coureurs n'ont pas été modifiés.";render();
  }
  else if(a==="addchrono"){
    var chname=(document.getElementById("chname").value||"").trim(),churl=(document.getElementById("churl").value||"").trim(),file=document.getElementById("chlogo").files[0];
    if(!chname){var cm=document.getElementById("chmsg");if(cm)cm.textContent="Indique le nom du chronométreur.";return;}
    function finishChrono(logo){S.chronos=S.chronos||[];S.chronos.push({id:uid(),name:chname,url:churl,logo:logo||""});msg.sync="Fiche chronométreur ajoutée.";save();render();}
    if(file){if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>512000){var cm2=document.getElementById("chmsg");if(cm2)cm2.textContent="Choisis un logo PNG, JPG ou WebP de moins de 500 Ko.";return;}var reader=new FileReader();reader.onload=function(){finishChrono(String(reader.result||""));};reader.onerror=function(){var cm3=document.getElementById("chmsg");if(cm3)cm3.textContent="Impossible de lire le logo.";};reader.readAsDataURL(file);}
    else finishChrono("");
  }
  else if(a==="delchrono"){
    if(!confirm("Supprimer cette fiche chronométreur ?"))return;
    S.chronos=(S.chronos||[]).filter(function(c){return c.id!==v});save();render();
  }
  else if(a==="addplannedrace"){var pn=$('#cn').value.trim(),pd=($('#cdistother').value.trim()||($('#cdist').value==='Autre'?'':$('#cdist').value)).trim(),pp=$('#cprovider').value,pdate=$('#cdate').value;if(!pn||!pd||!pp||!pdate){msg.race='Indique le nom, la distance, le chronométreur et la date de la course à venir.';render();return;}if(S.races.some(function(c){return norm(c.name)===norm(pn)&&c.dist===pd&&c.date===pdate})){msg.race='Cette course existe déjà.';render();return;}S.races.push({id:uid(),name:pn,dist:pd,date:pdate,city:(document.getElementById("crace-city").value||"").trim(),provider:pp,department:document.getElementById("crace-dept").value||"",type:document.getElementById("crace-type").value||"route",results:[]});S.races.sort(function(x,y){return String(x.date).localeCompare(String(y.date));});save();msg.race='Course à venir ajoutée. Elle est disponible dans les profils, sans modifier le classement ELO.';render();}
  else if(a==="addrace")addRace();
  else if(a==="reg"){
    var n=$("#rn").value.trim().replace(/\s+/g," ");
    if(n.split(" ").length<2){msg.reg="Écris ton nom et ton prénom.";return render()}
    var kn=function(s){return norm(s).trim().split(" ").sort().join(" ")},ex2=S.runners.filter(function(r){return kn(r.name)===kn(n)})[0];if(ex2){S.me=ex2.id;msg.reg="";save();return render()}
    var r={id:uid(),name:n,sex:$("#rs").value,cat:$("#rc").value};S.runners.push(r);S.me=r.id;msg.reg="";save();render();
  }
  else if(a==='approveaccount'||a==='rejectaccount'){
    if(!S.admin){alert('Action réservée à l’administration.');return;}
    (async function(){var status=a==='approveaccount'?'approved':'rejected';var q=await sb.from('runner_accounts').update({status:status,approved_at:status==='approved'?new Date().toISOString():null}).eq('user_id',v);if(q.error)alert(q.error.message);else loadPendingAccounts(true);})();
  }
  else if(a==='runner_signup'||a==='runner_login'||a==='runner_request_link'){
    (async function(){function showAccountMessage(message){msg.runnerAccount=message;var status=document.getElementById('runneraccountmsg');if(status)status.textContent=message;}try{
      var email=document.getElementById('runneremail'),password=document.getElementById('runnerpassword');
      if(a==='runner_signup'){
        var chosen=getRunnerByName();var newRunnerName=(document.getElementById('signupfullname').value||'').trim().replace(/\s+/g,' ');if(!chosen&&!newRunnerName){showAccountMessage('Sélectionne ta fiche existante ou renseigne ton nom et ton prénom pour en créer une nouvelle.');return;}
        var sex=document.getElementById('signupsex').value,dob=document.getElementById('signupdob').value,terms=document.getElementById('signupterms').checked,consent=document.getElementById('signupconsent').checked,guardian=document.getElementById('signupguardian').checked,guardianEmail=document.getElementById('signupguardianemail').value.trim(),referralCode=(document.getElementById('signupreferral').value||'').trim().toUpperCase();
        if(referralCode&&!/^[A-Z0-9]{3,32}$/.test(referralCode)){showAccountMessage('Le code parrain doit contenir uniquement des lettres et des chiffres (3 à 32 caractères).');return;}
        if(!email.value.trim()||!password.value||password.value.length<8){showAccountMessage('Indique un e-mail et un mot de passe de 8 caractères minimum.');return;}
        if(!['H','F'].includes(sex)||!dob||!terms||!consent){showAccountMessage('Le sexe, la date de naissance et les deux accords sont obligatoires.');return;}
        var birthInfo=parseBirthDate(dob);if(!birthInfo){showAccountMessage('La date de naissance est invalide. Utilise le calendrier et vérifie qu’elle n’est pas dans le futur.');return;}var age=birthInfo.age;if(age<18&&(!guardian||!guardianEmail)){showAccountMessage('Pour un mineur, l’accord du représentant légal et son e-mail sont obligatoires.');return;}
        var signupMetadata={runner_id:chosen?chosen.id:null,new_runner_name:chosen?null:newRunnerName,sex:sex,date_of_birth:dob,terms_accepted:terms,publication_consent:consent,guardian_authorized:guardian,guardian_email:guardianEmail,consent_version:'2026-11-19'};if(referralCode)signupMetadata.referral_code=referralCode;var su=await sb.auth.signUp({email:email.value.trim(),password:password.value,options:{data:signupMetadata}});if(su.error)throw su.error;
        if(su.data.session){rememberDailyLogin();if(chosen){var ins=await sb.from('runner_accounts').insert({user_id:su.data.user.id,runner_id:chosen.id,status:'pending'});if(ins.error)throw ins.error;pendingRunner=chosen.id;}else{var created=await sb.rpc('elo_create_my_runner_profile',{p_name:newRunnerName,p_sex:sex,p_date_of_birth:dob});if(created.error)throw created.error;window.location.reload();return;}}
        msg.runnerAccount=chosen?'Compte créé. Valide ton e-mail si demandé, puis connecte-toi pour finaliser le rattachement.':'Compte créé. Valide ton e-mail si demandé, puis connecte-toi : ta fiche sera créée automatiquement.';
      }else if(a==='runner_login'){
        var lg=await sb.auth.signInWithPassword({email:email.value.trim(),password:password.value});if(lg.error)throw lg.error;rememberDailyLogin();var md=lg.data.user&&lg.data.user.user_metadata||{};if(md.new_runner_name&&!md.runner_id){var created=await sb.rpc('elo_create_my_runner_profile',{p_name:md.new_runner_name,p_sex:md.sex,p_date_of_birth:md.date_of_birth});if(created.error)throw created.error;window.location.reload();return;}await refreshRunnerAuth();accountPopoverOpen=false;msg.runnerAccount=linkedRunner?'Compte connecté et profil reconnu.':'Connecté. Sélectionne ta fiche pour demander le rattachement.';
      }else{
        var pick=getRunnerByName();if(!pick){msg.runnerAccount='Choisis une fiche existante dans la liste.';render();return;}
        var existing=await sb.from('runner_accounts').select('user_id').eq('runner_id',pick.id).maybeSingle();if(existing.data){msg.runnerAccount='Cette fiche est déjà associée à un compte. Contacte l’administration en cas d’erreur.';render();return;}
        var rq=await sb.from('runner_accounts').insert({user_id:authUser.id,runner_id:pick.id,status:'pending'});if(rq.error)throw rq.error;pendingRunner=pick.id;msg.runnerAccount='Demande envoyée. Ton profil sera activé après vérification.';
      }
      await refreshRunnerAuth();render();
    }catch(err){showAccountMessage('Impossible de traiter la demande : '+(err.message||'erreur Supabase'));}})();
  }
  else if(a==='reassignProfileResult'){
    (async function(){try{
      if(!S.admin)throw new Error('Cette opération est réservée à l’administration.');
      var sess=await sb.auth.getSession();
      if(!sess.data.session||sess.data.session.user.id!==ADMIN_AUTH_USER_ID)throw new Error('Session administrateur expirée. Reconnecte-toi.');
      var raceId=b.dataset.race,race=S.races.find(function(x){return String(x.id)===String(raceId)});
      if(!race)throw new Error('Course introuvable.');
      var sourceId=String(v),field=b.parentNode.querySelector('[data-role="reassign-target"]'),typed=String(field&&field.value||'').trim();
      if(!typed)throw new Error('Saisis le nom du coureur à rechercher.');
      var matches=S.runners.filter(function(x){return x.id!==sourceId&&!isAnonymousRunnerName(x.name)&&(norm(runnerSelectionLabel(x)).trim()===norm(typed).trim()||norm(runnerDisplayName(x)).trim()===norm(typed).trim());});
      if(matches.length!==1)throw new Error(matches.length?'Plusieurs coureurs correspondent à ce nom. Ajoute le club ou la catégorie pour préciser.':'Aucun coureur trouvé. Choisis un nom proposé dans la recherche.');
      var targetId=String(matches[0].id);
      if(targetId===sourceId)throw new Error('La fiche de destination est identique à la fiche actuelle.');
      var result=race.results.find(function(x){return String(x.id)===sourceId});
      if(!result||!isProfileResultExcluded(sourceId,raceId))throw new Error('Ce résultat n’est plus dans les résultats écartés de ce profil.');
      if(race.results.some(function(x){return String(x.id)===targetId}))throw new Error('Ce coureur possède déjà un résultat pour cette course. Transfert annulé pour éviter un doublon.');
      var target=S.runners.find(function(x){return String(x.id)===targetId});
      if(!target)throw new Error('Fiche coureur de destination introuvable.');
      var source=S.runners.find(function(x){return String(x.id)===sourceId});
      var targetLabel=[runnerDisplayName(target),target.club||target.team||'Club non renseigné'].join(' — ');
      if(!confirm('Réattribuer le résultat de '+(source?runnerDisplayName(source):'ce profil')+' à '+targetLabel+' ? Le temps et la place dans le classement de la course seront conservés.'))return;
      result.id=targetId;
      // L’exclusion d’origine est conservée comme trace ; elle ne s’applique plus puisque le résultat change de runner_id.
      invalidateEloCache();save(true);render();
    }catch(err){alert('Impossible de réattribuer ce résultat : '+(err.message||'erreur Supabase'));}})();
  }
  else if(a==='excludeProfileResult'||a==='restoreProfileResult'){
    (async function(){try{if(!authUser||!linkedRunner||linkedRunner!==v)throw new Error('Connecte-toi au compte associé à ce profil pour modifier tes résultats.');var raceId=b.dataset.race;if(!raceId)throw new Error('Course introuvable.');var race=S.races.find(function(c){return String(c.id)===String(raceId)});if(!race||!race.results.some(function(x){return String(x.id)===String(v)}))throw new Error('Ce résultat n’existe plus dans le classement de la course.');if(a==='excludeProfileResult'){if(!confirm('Écarter ce résultat de ton profil ? Il restera dans le classement de la course.'))return;var ins=await sb.from('runner_result_exclusions').insert({runner_id:v,race_id:raceId});if(ins.error&&ins.error.code!=='23505')throw ins.error;if(!isProfileResultExcluded(v,raceId))profileResultExclusions.push({runner_id:v,race_id:raceId});}else{if(!confirm('Rétablir ce résultat dans ton profil ?'))return;var del=await sb.from('runner_result_exclusions').delete().eq('runner_id',v).eq('race_id',raceId);if(del.error)throw del.error;profileResultExclusions=profileResultExclusions.filter(function(x){return !(String(x.runner_id)===String(v)&&String(x.race_id)===String(raceId));});}invalidateEloCache();render();}catch(err){alert('Impossible de modifier ce résultat : '+(err.message||'erreur Supabase'));}})();
  }
  else if(a==='runner_logout'){(async function(){await sb.auth.signOut();try{localStorage.removeItem('elo-course-auth-day')}catch(e){}authUser=null;linkedRunner=null;pendingRunner=null;accountPopoverOpen=false;msg.runnerAccount='Déconnecté.';render();})();}
  else if(a==='saveprofiledetails'){
    (async function(){
      var button=b, status=document.getElementById('profiledetailmsg');
      try{
        if(!authUser||!linkedRunner)throw new Error('Connecte-toi avec ton compte coureur lié pour modifier cette présentation.');
        var club=(document.getElementById('profileclub').value||'').trim(),city=(document.getElementById('profilecity').value||'').trim(),bio=(document.getElementById('profilebio').value||'').trim(),objective=(document.getElementById('profileobjective').value||'').trim(),strava=(document.getElementById('profilestrava').value||'').trim(),motto=(document.getElementById('profilemotto').value||'').trim(),favoriteRaceId=document.getElementById('profilefavorite').value,favoriteRaceNote=(document.getElementById('profilefavoritenote').value||'').trim(),favoriteRacePhoto=(document.getElementById('profilefavoritephoto').value||'').trim();
        if(strava&&!/^https:\/\/(www\.)?strava\.com\/[A-Za-z0-9_\-/?=&%.]+$/i.test(strava))throw new Error('Le lien doit être une adresse https://www.strava.com/…');if(favoriteRacePhoto&&!/^https:\/\//i.test(favoriteRacePhoto))throw new Error('La photo doit utiliser une adresse https://.');
        button.disabled=true;button.textContent='Enregistrement en cours…';
        if(status){status.textContent='Enregistrement en cours…';status.style.display='block';}
        var q=await sb.from('runner_profile_details').upsert({runner_id:linkedRunner,user_id:authUser.id,club:club,city:city,bio:bio,objective:objective,strava_url:strava||null,motto:motto,favorite_race_id:favoriteRaceId||null,favorite_race_note:favoriteRaceNote||null,favorite_race_photo_url:favoriteRacePhoto||null,updated_at:new Date().toISOString()},{onConflict:'runner_id'});
        if(q.error)throw q.error;
        runnerDetails[linkedRunner]={runner_id:linkedRunner,club:club,city:city,bio:bio,objective:objective,strava_url:strava,motto:motto,favorite_race_id:favoriteRaceId,favorite_race_note:favoriteRaceNote,favorite_race_photo_url:favoriteRacePhoto};
        msg.profileDetails='Présentation enregistrée avec succès dans Supabase.';
        render();
      }catch(err){
        msg.profileDetails='Échec de l’enregistrement : '+(err.message||'erreur Supabase');
        var live=document.getElementById('profiledetailmsg');
        if(live){live.textContent=msg.profileDetails;live.style.display='block';}
        button.disabled=false;button.textContent='Réessayer l’enregistrement';
      }
    })();
  }
  else if(a==='savePrivateDetails'){
    (async function(){
      var button=document.querySelector('[data-act="savePrivateDetails"]');
      var live=document.getElementById('privateDetailsMsg');
      try{
        if(!authUser||!linkedRunner)throw new Error('Connecte-toi avec ton compte coureur validé.');
        var sex=document.getElementById('privateSex').value,dob=document.getElementById('privateDob').value,terms=document.getElementById('privateTerms').checked,consent=document.getElementById('privateConsent').checked;
        if(!['H','F'].includes(sex)||!dob)throw new Error('Indique le sexe et la date de naissance.');
        if(!terms||!consent)throw new Error('Coche les deux accords pour confirmer la mise à jour.');
        var birthInfo=parseBirthDate(dob);if(!birthInfo)throw new Error('La date de naissance est invalide. Vérifie le jour, le mois et l’année.');var age=birthInfo.age;
        var cat=null;if(age>=35){var level=Math.min(10,Math.floor((age-35)/5));cat='M'+level;}
        else if(age>=23)cat='SE';else if(age>=20)cat='ES';else if(age>=18)cat='JU';else if(age>=16)cat='CA';
        if(button){button.disabled=true;button.textContent='Enregistrement en cours…';}
        msg.profilePrivate='Enregistrement en cours…';if(live)live.textContent=msg.profilePrivate;
        var rpc=await sb.rpc('elo_update_my_runner_private_details',{p_sex:sex,p_date_of_birth:dob,p_runner_id:linkedRunner,p_category:cat,p_terms_accepted:terms,p_publication_consent:consent});if(rpc.error)throw rpc.error;
        privateRunnerDetails[linkedRunner]={sex:sex,date_of_birth:dob};var rr=S.runners.find(function(r){return r.id===linkedRunner;});if(rr){rr.sex=sex;if(cat)rr.cat=cat;}
        msg.profilePrivate='Informations privées enregistrées avec succès. Le classement sera recalculé avec le bon sexe et la catégorie.';render();
      }catch(err){
        msg.profilePrivate='Échec de l’enregistrement des informations privées : '+(err.message||'erreur Supabase');
        if(live)live.textContent=msg.profilePrivate;
        if(button){button.disabled=false;button.textContent='Réessayer l’enregistrement';}
      }
    })();return;
  }
  else if(a==='uploadavatar'){
    (async function(){
      var am=document.getElementById('avatarmessage');
      try{
        if(!authUser||!linkedRunner)throw new Error('Ton compte doit être connecté et rattaché à une fiche coureur validée.');
        var input=document.getElementById('avatarfile'),f=input&&input.files&&input.files[0];
        if(!f||!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>2097152)throw new Error('Choisis une image JPG, PNG ou WebP de 2 Mo maximum.');
        if(am)am.textContent='Envoi de la photo…';
        var path=authUser.id+'/'+Date.now()+'-'+f.name.replace(/[^a-zA-Z0-9._-]/g,'_');
        var up=await sb.storage.from('photos-coureurs').upload(path,f,{upsert:true,contentType:f.type});
        if(up.error)throw up.error;
        var pub=sb.storage.from('photos-coureurs').getPublicUrl(path).data.publicUrl;
        var saved=await sb.from('runner_avatars').upsert({user_id:authUser.id,runner_id:linkedRunner,avatar_url:pub,updated_at:new Date().toISOString()},{onConflict:'user_id'});
        if(saved.error)throw saved.error;
        avatarMap[linkedRunner]=pub;
        var avatar=document.querySelector('.pf-hero .pf-avatar');
        if(avatar){avatar.innerHTML='<img src="'+esc(pub)+'" alt="Ma photo de profil" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';if(publicStyleData[String(linkedRunner)])applyPublicRunnerStyle(linkedRunner);}
        if(am)am.textContent='Photo de profil enregistrée.';
        if(input)input.value='';
      }catch(err){
        var message='Photo non enregistrée : '+(err&&err.message?err.message:'Erreur inconnue');
        if(am)am.textContent=message;else alert(message);
      }
    })();
  }
  else if(a==='sendduelchallenge'){(async function(){try{if(!authUser||linkedRunner!==v)throw new Error('Connecte-toi avec le compte lié à ton profil.');var race=window.eloNextRaces&&window.eloNextRaces[v];if(!race)throw new Error('Déclare d’abord ta participation à une prochaine course.');var field=document.getElementById('duelChallengeOpponentSearch'),typed=(field&&field.value||'').trim(),found=S.runners.filter(function(x){if(isAnonymousRunnerName(x.name))return false;var label=runnerSelectionLabel(x);return x.id!==v&&(norm(label).trim()===norm(typed).trim()||norm(runnerDisplayName(x)).trim()===norm(typed).trim());});if(found.length!==1)throw new Error(found.length?'Plusieurs coureurs portent ce nom. Affine la recherche.':'Aucun coureur trouvé avec ce nom.');var opponent=found[0],existing=await sb.from('runner_duel_challenges').select('id').eq('challenger_runner_id',v).eq('opponent_runner_id',opponent.id).eq('race_id',race.race_id).in('status',['pending','accepted']).limit(1);if(existing.error)throw existing.error;if(existing.data&&existing.data.length)throw new Error('Un défi existe déjà avec ce coureur pour cette course.');var ins=await sb.from('runner_duel_challenges').insert({challenger_runner_id:v,opponent_runner_id:opponent.id,race_id:race.race_id,race_name:race.race_name,race_date:race.race_date,distance:race.distance,status:'pending'}).select().single();if(ins.error)throw ins.error;await loadSocial(v);}catch(err){alert('Invitation non envoyée : '+(err.message||'erreur Supabase'));}})();return;}else if(a==='respondduelchallenge'){(async function(){try{if(!authUser||!linkedRunner)throw new Error('Connecte-toi avec ton compte coureur.');var response=b.dataset.response;if(['accepted','refused'].indexOf(response)<0)throw new Error('Réponse invalide.');var q=await sb.rpc('elo_respond_duel_challenge',{p_challenge_id:v,p_response:response});if(q.error)throw q.error;await loadSocial(linkedRunner);}catch(err){alert('Réponse impossible : '+(err.message||'erreur Supabase'));}})();return;}else if(a==='cancelduelchallenge'){(async function(){try{if(!authUser||!linkedRunner)throw new Error('Connecte-toi avec ton compte coureur.');var q=await sb.rpc('elo_cancel_duel_challenge',{p_challenge_id:v});if(q.error)throw q.error;await loadSocial(linkedRunner);}catch(err){alert('Annulation impossible : '+(err.message||'erreur Supabase'));}})();return;}else if(a==='savenextrace'){
    (async function(){try{var c=S.races.filter(function(x){return x.id===document.getElementById('nextrace').value})[0];if(!c||['Klikego','Breizh Chrono','IPITOS'].indexOf(c.provider)<0)throw new Error('Choisis une course future importée par un chronométreur autorisé.');var q=await sb.from('runner_next_races').upsert({runner_id:linkedRunner,race_id:c.id,race_name:c.name,race_date:c.date,distance:c.dist,provider:c.provider,updated_at:new Date().toISOString()},{onConflict:'runner_id'});if(q.error)throw q.error;window.eloNextRaces[linkedRunner]={runner_id:linkedRunner,race_id:c.id,race_name:c.name,race_date:c.date,distance:c.dist,provider:c.provider};render();}catch(err){msg.runnerAccount=err.message;render();}})();
  }
  else if(a==='removenextrace'){(async function(){await sb.from('runner_next_races').delete().eq('runner_id',linkedRunner);delete window.eloNextRaces[linkedRunner];render();})();}
  else if(a==='postcomment'){
    (async function(){try{var race=S.races.filter(function(c){return c.id===document.getElementById('commentrace').value})[0],body=document.getElementById('commentbody').value.trim();if(!race||!body)throw new Error('Choisis une course et écris un commentaire.');var q=await sb.from('runner_comments').insert({race_id:race.id,race_name:race.name,race_distance:race.dist,race_date:race.date||null,target_runner_id:window.eloSocialTarget,author_runner_id:linkedRunner,body:body});if(q.error)throw q.error;await loadSocial(window.eloSocialTarget);}catch(err){msg.runnerAccount=err.message;render();}})();
  }
  else if(a==='replycomment'){
    var body=prompt('Ta réponse :');if(body&&body.trim())(async function(){try{var q=await sb.from('runner_comments').select('race_id,race_name,race_distance,race_date,target_runner_id').eq('id',v).single();if(q.error)throw q.error;var ins=await sb.from('runner_comments').insert({race_id:q.data.race_id,race_name:q.data.race_name,race_distance:q.data.race_distance,race_date:q.data.race_date,target_runner_id:q.data.target_runner_id,author_runner_id:linkedRunner,parent_id:v,body:body.trim()});if(ins.error)throw ins.error;await loadSocial(q.data.target_runner_id);}catch(err){alert(err.message);}})();
  }
  else if(a==='readnotifications'){(async function(){var q=await sb.from('runner_notifications').update({read_at:new Date().toISOString()}).eq('recipient_runner_id',linkedRunner).is('read_at',null);if(q.error)alert(q.error.message);else await loadSocial(linkedRunner);})();}
  else if(a==='deletecomment'){if(!confirm('Supprimer ce commentaire ?'))return;(async function(){var q=await sb.from('runner_comments').delete().eq('id',v);if(q.error)alert(q.error.message);else{if(window.eloSocialTarget)await loadSocial(window.eloSocialTarget);if(S.admin)loadPendingAccounts(true);}})();}
  else if(a==='reportcomment'){
    var reason=prompt('Pourquoi souhaites-tu signaler ce commentaire ?');if(reason&&reason.trim())(async function(){var q=await sb.from('runner_comments').select('author_runner_id,target_runner_id').eq('id',v).single();if(q.error)return alert(q.error.message);var ins=await sb.from('runner_comment_reports').insert({comment_id:v,reporter_runner_id:linkedRunner,reason:reason.trim()});if(ins.error)alert(ins.error.message);else alert('Signalement transmis à l’administration.');})();
  }
  else if(a==="gsex"||a==="gcat"){if(a==="gsex")S.gsex=v;else S.gcat=v;var sx=S.gsex||"all",ct=S.gcat||"all";S.group=sx==="all"&&ct==="all"?"all":ct==="all"?sx:(sx==="all"?"*|"+ct:sx+"|"+ct);savePrefs();render()}
  else if(a==="setcode"){msg.adm="Utilise ton compte administrateur Supabase.";render()}
  else if(a==="login"){
    (async function(){try{var email=$("#admemail").value.trim(),password=$("#adm").value;var result=await sb.auth.signInWithPassword({email:email,password:password});
      if(result.error){msg.adm="Connexion refusée : vérifie ton e-mail et ton mot de passe.";S.admin=false;render();return;}
      S.admin=(result.data.user.id===ADMIN_AUTH_USER_ID);adminModeExplicit=S.admin;msg.adm=S.admin?"":"Ce compte n'est pas autorisé à administrer le site.";render();
    }catch(err){msg.adm="Connexion Supabase impossible.";render();}})();
  }
  else if(a==="openrace"){raceListScrollY=window.scrollY||0;raceListScrollOpen=v;if(S.open!==v){S.raceResultsPage=1;S.raceResultsQuery="";}S.open=(S.open===v?null:v);render();requestAnimationFrame(function(){window.scrollTo(0,raceListScrollY);});}
  else if(a==="cleandemo"){S.runners=S.runners.filter(function(r){return !r.demo});S.races=S.races.filter(function(c){return !c.demo});if(S.me&&!S.runners.some(function(r){return r.id===S.me}))S.me=null;save(true);render()}
  else if(a==="adminoff"){adminModeExplicit=false;S.admin=false;adminLoginRequested=false;msg.adm="";S.view="me";render();window.scrollTo(0,0)}
  else if(a==="export"){var t=$("#bk");t.value=JSON.stringify({runners:S.runners,races:S.races,chronos:S.chronos||[],trash:S.trash||[]});t.focus();t.select();$("#bkmsg").textContent=S.runners.length+" coureurs et "+S.races.length+" courses. Copie tout le texte ci-dessus."}
  else if(a==="restore"){try{var d=JSON.parse($("#bk").value);if(!d.runners||!d.races)throw 0;S.runners=d.runners;S.races=d.races;S.chronos=d.chronos||S.chronos||[];S.trash=d.trash||S.trash||[];save(true);msg.race="Sauvegarde restaurée : "+d.runners.length+" coureurs, "+d.races.length+" courses.";render2("races")}catch(x){$("#bkmsg").textContent="Texte de sauvegarde invalide. Colle-le en entier."}}
  else if(a==="logout"){S.me=null;save();render()}
  else if(a==="reset"){
    if(b.dataset.arm){S={runners:[],races:[],me:null,view:"rank",dist:S.dist};save(true);render()}
    else{b.dataset.arm=1;b.textContent="Confirmer : tout effacer ?"}
  }
});
sb.auth.onAuthStateChange(function(event,session){if(event==="INITIAL_SESSION")return;setTimeout(async function(){S.admin=!!(adminModeExplicit&&session&&session.user&&session.user.id===ADMIN_AUTH_USER_ID);await refreshRunnerAuth();if(session&&session.user&&session.user.id===ADMIN_AUTH_USER_ID)refreshSeoRankCache();render();},0);});
// L'accueil reste léger : les données complètes ne sont lues qu'à l'ouverture d'une rubrique qui en a besoin.
(async function(){
  try{
    var auth=await sb.auth.getSession();
    await refreshRunnerAuth();
    S.admin=!!(adminModeExplicit&&auth.data.session&&auth.data.session.user&&auth.data.session.user.id===ADMIN_AUTH_USER_ID);
    render();
    if(S.view==="upcoming")loadUpcomingCourses();
  }catch(e){
    remoteReady=false;console.error("Initialisation Supabase impossible :",e);
    msg.sync="Initialisation Supabase impossible : "+(e.message||"erreur inconnue");render();
  }
})();

})();

/* Déploiement synchronisé avec les filtres des épreuves publiées du 08/12/2026. */
