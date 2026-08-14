const state = {
  from:{id:"USD",code:"USD",name:"US Dollar",name_ru:"Доллар США",type:"fiat",symbol:"$",icon:null},
  to:{id:"RUB",code:"RUB",name:"Russian Ruble",name_ru:"Российский рубль",type:"fiat",symbol:"₽",icon:null},
  fiat:[], popularCrypto:[], modalSide:"from", modalType:"all", language:localStorage.getItem("kcc_language")||"en",
  rateCache:new Map(), searchCache:new Map(), searchTimer:null, convertTimer:null, searchController:null, convertController:null
};

const $=id=>document.getElementById(id);
const I18N={
  en:{language:"English",engine:"UNIVERSAL EXCHANGE ENGINE",heroCopy:"Instantly convert fiat currencies and crypto assets in one clean interface.",kicker:"KCC / CONVERTER",calculator:"Currency Calculator",send:"YOU SEND",receive:"YOU RECEIVE",amountHint:"Enter any amount",loading:"Fetching live rate…",updated:"Updated",all:"ALL",fiat:"FIAT",crypto:"CRYPTO",selectAsset:"SELECT ASSET",chooseSource:"Choose source",chooseDestination:"Choose destination",searchPlaceholder:"Search name, symbol or ticker…",modalNote:"Fiat reference rates update daily. Crypto prices are live market data.",noAssets:"No assets found.\nTry a different symbol or name.",card1Title:"FIAT × FIAT",card1Text:"Global currencies with live market reference rates.",card2Title:"CRYPTO × FIAT",card2Text:"Bitcoin, Ethereum and thousands of searchable assets.",card3Title:"CRYPTO × CRYPTO",card3Text:"Compare digital assets through a live USD bridge.",offline:"RATE ERROR"},
  ru:{language:"Русский",engine:"УНИВЕРСАЛЬНЫЙ ОБМЕННЫЙ ДВИЖОК",heroCopy:"Мгновенно конвертируйте мировые валюты и криптоактивы в одном интерфейсе.",kicker:"KCC / КОНВЕРТЕР",calculator:"Конвертер валют",send:"ВЫ ОТПРАВЛЯЕТЕ",receive:"ВЫ ПОЛУЧАЕТЕ",amountHint:"Введите любую сумму",loading:"Получаем актуальный курс…",updated:"Обновлено",all:"ВСЕ",fiat:"ФИАТ",crypto:"КРИПТО",selectAsset:"ВЫБОР АКТИВА",chooseSource:"Выберите исходную валюту",chooseDestination:"Выберите валюту получения",searchPlaceholder:"Поиск по названию или тикеру…",modalNote:"Фиатные курсы обновляются ежедневно. Криптокурсы берутся с рынка.",noAssets:"Ничего не найдено.\nПопробуйте другой тикер или название.",card1Title:"ФИАТ × ФИАТ",card1Text:"Мировые валюты с актуальными справочными курсами.",card2Title:"КРИПТО × ФИАТ",card2Text:"Bitcoin, Ethereum и тысячи доступных для поиска активов.",card3Title:"КРИПТО × КРИПТО",card3Text:"Сравнение цифровых активов через актуальный USD-курс.",offline:"ОШИБКА КУРСА"}
};
const slogans={
  en:["Money moves. Power follows.","The world runs on currency.","Make every unit count.","Capital knows no borders.","Where money moves, markets follow.","One world. Infinite rates.","Numbers move. Fortunes change.","Your money. Your market. Your rate.","Turn value into motion.","Money has no borders.","Every currency has a story.","Control the value, control the move."],
  ru:["Деньги движутся — рынок следует за ними.","Капитал не знает границ.","Каждая единица имеет значение.","Мир работает на движении денег.","Один мир. Бесконечное количество курсов.","Цифры меняются — состояния растут.","Деньги не имеют границ.","Там, где движутся деньги, меняется рынок.","Превращайте стоимость в движение.","Ваши деньги. Ваш рынок. Ваш курс.","Курс меняется — возможности остаются.","Контролируйте стоимость. Контролируйте движение."]
};

function t(k){return I18N[state.language][k]||k}
function escapeHtml(s=""){return s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))}
function flagUrl(code){const special={EUR:"eu",USD:"us",RUB:"ru",GBP:"gb",JPY:"jp",CNY:"cn",KRW:"kr"};return `https://flagcdn.com/48x36/${special[code]||code.toLowerCase().slice(0,2)}.png`}
function iconMarkup(a){if(a.icon)return `<img src="${escapeHtml(a.icon)}" alt="" loading="lazy">`;if(a.type==="fiat")return `<img src="${flagUrl(a.code)}" alt="" loading="lazy" onerror="this.style.display='none';this.parentElement.textContent='${escapeHtml(a.code.slice(0,2))}'">`;return escapeHtml(a.code?.slice(0,3)||"?")}
function setStatus(text,bad=false){$("statusText").textContent=text;$("statusText").style.color=bad?"#ff9aaf":""}
function randomSlogan(){const arr=slogans[state.language];const text=arr[Math.floor(Math.random()*arr.length)];$("slogan").innerHTML=escapeHtml(text).replace(/\s+(?![^<]*>)([^\s]+)$/,' <em>$1</em>')}

function applyLanguage(){
  document.documentElement.lang=state.language;
  document.querySelectorAll("[data-i18n]").forEach(el=>el.textContent=t(el.dataset.i18n));
  document.querySelectorAll("[data-placeholder]").forEach(el=>el.placeholder=t(el.dataset.placeholder));
  $("languageLabel").textContent=t("language");
  $("modalTitle").textContent=state.modalSide==="from"?t("chooseSource"):t("chooseDestination");
  randomSlogan();
  setAsset("from",state.from);setAsset("to",state.to);
  if($('modalBackdrop').hidden===false) renderAssets();
  localStorage.setItem("kcc_language",state.language);
}
function setAsset(side,a){state[side]=a;const p=side==="from"?"from":"to";$(`${p}Code`).textContent=a.code;$(`${p}Name`).textContent=state.language==="ru"?(a.name_ru||a.name):a.name;$(`${p}Icon`).innerHTML=iconMarkup(a)}
async function getJson(url,options={}){const r=await fetch(url,options);const data=await r.json();if(!r.ok||data.ok===false)throw new Error(data.error||`HTTP ${r.status}`);return data}

async function init(){
  try{
    const data=await getJson("/api/fiat");state.fiat=data.currencies;
    setAsset("from",{...state.from,...(state.fiat.find(x=>x.code==="USD")||{})});setAsset("to",{...state.to,...(state.fiat.find(x=>x.code==="RUB")||{})});
    await convert(true); setStatus("LIVE RATES");
  }catch(e){setStatus(t("offline"),true);$("updatedText").textContent=e.message}
}
async function loadPopularCrypto(){try{const data=await getJson("/api/crypto/popular");state.popularCrypto=data.coins}catch(e){}}
async function openModal(side){state.modalSide=side;state.modalType="all";$("modalTitle").textContent=side==="from"?t("chooseSource"):t("chooseDestination");$("assetSearch").value="";$('modalBackdrop').hidden=false;document.body.style.overflow="hidden";document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.type==='all'));if(!state.popularCrypto.length) await loadPopularCrypto(); renderAssets();setTimeout(()=>$('assetSearch').focus(),50)}
function closeModal(){$('modalBackdrop').hidden=true;document.body.style.overflow=""}
function matches(a,q){if(!q)return true;q=q.toLowerCase();return [a.name,a.name_ru,a.code,a.id].some(v=>(v||"").toLowerCase().includes(q))}
function renderAssets(results=null){const q=$("assetSearch").value.trim();let assets=results||[...state.fiat,...state.popularCrypto];if(state.modalType!=="all")assets=assets.filter(a=>a.type===state.modalType);assets=assets.filter(a=>matches(a,q)).slice(0,80);const list=$("assetList");if(!assets.length){list.innerHTML=`<div class="empty">${t("noAssets").replace('\n','<br>')}</div>`;return}list.innerHTML=assets.map(a=>`<button class="asset-row" data-id="${escapeHtml(a.id)}" data-type="${a.type}"><span class="asset-icon">${iconMarkup(a)}</span><span class="asset-row-main"><b>${escapeHtml(state.language==='ru'?(a.name_ru||a.name):a.name)}</b><span>${escapeHtml(a.code)} ${a.rank?`· #${a.rank}`:""}</span></span><span class="asset-row-type">${a.type.toUpperCase()}</span></button>`).join("");list.querySelectorAll('.asset-row').forEach(btn=>btn.addEventListener('click',()=>{const a=assets.find(x=>x.id===btn.dataset.id&&x.type===btn.dataset.type);if(a){setAsset(state.modalSide,a);closeModal();convert(true)}}))}
async function searchAssets(){const q=$("assetSearch").value.trim();if(state.searchController)state.searchController.abort();if(!q)return renderAssets();if(state.searchCache.has(q.toLowerCase()))return renderAssets(state.searchCache.get(q.toLowerCase()));renderAssets();if(state.modalType==='fiat')return;state.searchController=new AbortController();try{const data=await getJson(`/api/crypto/search?q=${encodeURIComponent(q)}`,{signal:state.searchController.signal});const merged=data.coins.concat(state.fiat.filter(x=>matches(x,q)));state.searchCache.set(q.toLowerCase(),merged);renderAssets(merged)}catch(e){if(e.name!=='AbortError'){} }}

function rateKey(){return `${state.from.type}|${state.from.id}|${state.to.type}|${state.to.id}`}
function niceNumber(n){if(!Number.isFinite(n))return '—';if(n===0)return '0';const a=Math.abs(n);if(a>=1e9)return n.toLocaleString('en-US',{maximumFractionDigits:2});if(a>=1)return n.toLocaleString('en-US',{maximumFractionDigits:6});return n.toLocaleString('en-US',{maximumSignificantDigits:8})}
function renderRate(rate,amount){$("result").textContent=niceNumber(amount*rate);$("rateLine").textContent=`1 ${state.from.code} ≈ ${niceNumber(rate)} ${state.to.code}`;$("updatedText").textContent=`${t("updated")} ${new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}`}
async function convert(initial=false){const amount=Number($("amount").value||0);const key=rateKey();const cached=state.rateCache.get(key);if(cached){renderRate(cached,amount);return}$("result").textContent="…";$("updatedText").textContent=t("loading");if(state.convertController)state.convertController.abort();state.convertController=new AbortController();try{const qs=new URLSearchParams({amount:String(amount),from:state.from.code,to:state.to.code,from_type:state.from.type,to_type:state.to.type,from_id:state.from.id,to_id:state.to.id});const data=await getJson(`/api/convert?${qs}`,{signal:state.convertController.signal});state.rateCache.set(key,data.rate);renderRate(data.rate,amount);setStatus("LIVE RATES")}catch(e){if(e.name==='AbortError')return;$("result").textContent="—";$("rateLine").textContent=e.message;$("updatedText").textContent=t("offline");setStatus(t("offline"),true)}}

$("fromSelect").addEventListener("click",()=>openModal("from"));$("toSelect").addEventListener("click",()=>openModal("to"));$("closeModal").addEventListener("click",closeModal);$("modalBackdrop").addEventListener("click",e=>{if(e.target===$("modalBackdrop"))closeModal()});$("assetSearch").addEventListener("input",()=>{clearTimeout(state.searchTimer);state.searchTimer=setTimeout(searchAssets,450)});
$("amount").addEventListener("input",()=>{clearTimeout(state.convertTimer);state.convertTimer=setTimeout(()=>{const key=rateKey();const cached=state.rateCache.get(key);if(cached)renderRate(cached,Number($("amount").value||0));else convert()},400)});
$("swapBtn").addEventListener("click",()=>{[state.from,state.to]=[state.to,state.from];setAsset("from",state.from);setAsset("to",state.to);convert(true)});
$("languageSelect").addEventListener("click",()=>{state.language=state.language==='en'?'ru':'en';applyLanguage()});
document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{state.modalType=tab.dataset.type;document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x===tab));searchAssets()}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('modalBackdrop').hidden)closeModal()});
applyLanguage();init();
