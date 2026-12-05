const countryData = [
  {name:"Nigeria",region:"Africa",flag:"🇳🇬"},{name:"Ghana",region:"Africa",flag:"🇬🇭"},{name:"South Africa",region:"Africa",flag:"🇿🇦"},{name:"Kenya",region:"Africa",flag:"🇰🇪"},{name:"Uganda",region:"Africa",flag:"🇺🇬"},{name:"Rwanda",region:"Africa",flag:"🇷🇼"},{name:"Senegal",region:"Africa",flag:"🇸🇳"},{name:"Egypt",region:"Africa",flag:"🇪🇬"},{name:"Morocco",region:"Africa",flag:"🇲🇦"},{name:"Ethiopia",region:"Africa",flag:"🇪🇹"},
  {name:"India",region:"Asia",flag:"🇮🇳"},{name:"Japan",region:"Asia",flag:"🇯🇵"},{name:"South Korea",region:"Asia",flag:"🇰🇷"},{name:"Indonesia",region:"Asia",flag:"🇮🇩"},{name:"Singapore",region:"Asia",flag:"🇸🇬"},{name:"Malaysia",region:"Asia",flag:"🇲🇾"},{name:"Philippines",region:"Asia",flag:"🇵🇭"},{name:"Pakistan",region:"Asia",flag:"🇵🇰"},{name:"Nepal",region:"Asia",flag:"🇳🇵"},
  {name:"United Kingdom",region:"Europe",flag:"🇬🇧"},{name:"France",region:"Europe",flag:"🇫🇷"},{name:"Germany",region:"Europe",flag:"🇩🇪"},{name:"Italy",region:"Europe",flag:"🇮🇹"},{name:"Spain",region:"Europe",flag:"🇪🇸"},{name:"Ireland",region:"Europe",flag:"🇮🇪"},{name:"Sweden",region:"Europe",flag:"🇸🇪"},{name:"Norway",region:"Europe",flag:"🇳🇴"},{name:"Netherlands",region:"Europe",flag:"🇳🇱"},
  {name:"United States",region:"Americas",flag:"🇺🇸"},{name:"Canada",region:"Americas",flag:"🇨🇦"},{name:"Mexico",region:"Americas",flag:"🇲🇽"},{name:"Brazil",region:"Americas",flag:"🇧🇷"},{name:"Argentina",region:"Americas",flag:"🇦🇷"},{name:"Chile",region:"Americas",flag:"🇨🇱"},{name:"Colombia",region:"Americas",flag:"🇨🇴"},{name:"Jamaica",region:"Americas",flag:"🇯🇲"},
  {name:"Australia",region:"Oceania",flag:"🇦🇺"},{name:"New Zealand",region:"Oceania",flag:"🇳🇿"},{name:"Fiji",region:"Oceania",flag:"🇫🇯"},{name:"Papua New Guinea",region:"Oceania",flag:"🇵🇬"}
];

const topicData = [
  ["⚖","Fundamental rights","Rights, liberties and constitutional protections"],
  ["◈","Citizenship & nationality","Citizenship, residence and nationality rules"],
  ["▤","Education","Education rights, duties and institutions"],
  ["⌂","Property & land","Ownership, leases and land administration"],
  ["◎","Privacy & digital rights","Data protection and online rights"],
  ["♙","Employment","Workplace rights and labour standards"],
  ["◇","Elections & democracy","Voting, representation and public office"],
  ["⌁","Business & commerce","Companies, trade and consumer rules"],
  ["▧","Taxation","Tax legislation and public revenue"],
  ["♧","Environment","Environmental duties and protections"],
  ["⇢","Transport","Road use, mobility and transport rules"],
  ["✚","Public safety","Public order and safety legislation"]
];

const byId = (id) => document.getElementById(id);
const toast = (message) => {
  const node = byId("toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(window.__atlasToastTimer);
  window.__atlasToastTimer = setTimeout(() => node.classList.remove("show"), 2800);
};

function showPage(page) {
  const allowed = ["home","constitutions","laws","ai","compare","account"];
  if (!allowed.includes(page)) page = "home";
  document.querySelectorAll("[data-page-view]").forEach((el) => el.classList.toggle("active", el.dataset.pageView === page));
  document.querySelectorAll("[data-page]").forEach((el) => el.classList.toggle("active", el.dataset.page === page));
  byId("mobileNav")?.classList.remove("open");
  byId("mobileMenuButton")?.setAttribute("aria-expanded","false");
  window.scrollTo({top:0,behavior:"smooth"});
  if (page === "ai") setTimeout(() => byId("chatInput")?.focus({preventScroll:true}), 160);
  history.replaceState(null,"",page === "home" ? location.pathname : "#" + page);
}

function renderCountries(query = "", region = "all") {
  const grid = byId("countryGrid");
  if (!grid) return;
  const q = query.trim().toLowerCase();
  const matches = countryData.filter((c) => (region === "all" || c.region === region) && (!q || c.name.toLowerCase().includes(q) || c.region.toLowerCase().includes(q)));
  grid.innerHTML = matches.map((c) => `
    <button class="country-card" type="button" data-country="${c.name}">
      <div class="country-card-top"><span class="country-flag">${c.flag}</span><span class="country-arrow">↗</span></div>
      <strong>${c.name}</strong><small>${c.region} · Jurisdiction directory</small>
    </button>`).join("");
  byId("countryEmpty")?.classList.toggle("hidden", matches.length > 0);
}

function renderTopics() {
  const grid = byId("topicGrid");
  if (!grid) return;
  grid.innerHTML = topicData.map(([icon,title,desc]) => `
    <button class="topic-card" type="button" data-topic="${title}">
      <span>${icon}</span><strong>${title}</strong><small>${desc}</small>
    </button>`).join("");
}

function submitQuestion(question, place = "") {
  const clean = question.trim();
  if (!clean) return;
  showPage("ai");
  const messages = byId("chatMessages");
  const user = document.createElement("div");
  user.className = "user-message";
  const bubble = document.createElement("span");
  bubble.textContent = place.trim() ? clean + "  ·  Place: " + place.trim() : clean;
  user.appendChild(bubble);
  messages.appendChild(user);

  const response = document.createElement("div");
  response.className = "assistant-message";
  const avatar = document.createElement("div");
  avatar.className = "assistant-avatar";
  avatar.textContent = "✳";
  const content = document.createElement("div");
  content.className = "message-content";
  const author = document.createElement("div");
  author.className = "message-author";
  author.textContent = "ATLAS INTELLIGENCE · PREVIEW";
  const box = document.createElement("div");
  box.className = "message-bubble";
  const title = document.createElement("h3");
  title.textContent = "Your question is ready for legal research.";
  const p = document.createElement("p");
  p.textContent = "The live AI research service and verified legal-document index have not been connected yet. I have not generated a legal conclusion from placeholder content.";
  const p2 = document.createElement("p");
  p2.className = "message-small";
  p2.textContent = "When connected, this research flow will identify the jurisdiction, search official constitutional and legislative sources, check the document's current status, and return cited provisions. For now, no claim is being made about whether the requested law exists.";
  box.append(title,p,p2);
  content.append(author,box);
  response.append(avatar,content);
  messages.append(response);
  byId("chatInput").value = "";
  byId("jurisdictionInput").value = "";
  messages.scrollTop = messages.scrollHeight;
  setTimeout(() => response.scrollIntoView({behavior:"smooth",block:"nearest"}),60);
}

function runSearch(query) {
  const q = query.trim();
  if (!q) { toast("Enter a country, law or legal topic to search."); return; }
  const found = countryData.find((c) => c.name.toLowerCase() === q.toLowerCase());
  if (found) {
    showPage("constitutions");
    byId("countryFilter").value = found.name;
    renderCountries(found.name, "all");
    toast(found.name + " found in the jurisdiction directory preview.");
    return;
  }
  byId("chatInput").value = q;
  byId("jurisdictionInput").value = "";
  submitQuestion(q);
}

document.addEventListener("click", (event) => {
  const nav = event.target.closest("[data-page]");
  if (nav) { event.preventDefault(); showPage(nav.dataset.page); }
  const country = event.target.closest("[data-country]");
  if (country) {
    toast(country.dataset.country + " is in the directory preview. Verified legal documents are not loaded yet.");
  }
  const continent = event.target.closest("[data-continent]");
  if (continent) {
    showPage("constitutions");
    byId("continentFilter").value = continent.dataset.continent;
    renderCountries("",continent.dataset.continent);
  }
  const topic = event.target.closest("[data-topic]");
  if (topic) {
    byId("chatInput").value = "Find and explain laws about " + topic.dataset.topic + " across relevant countries.";
    showPage("ai");
    byId("chatInput").focus();
  }
  const prompt = event.target.closest("[data-prompt]");
  if (prompt) {
    const input = byId("quickQuestion");
    if (input && prompt.closest(".quick-suggestions")) {
      input.value = prompt.dataset.prompt;
      input.focus();
    } else {
      showPage("ai");
      byId("chatInput").value = prompt.dataset.prompt;
      byId("chatInput").focus();
    }
  }
  if (!event.target.closest(".hero-search-wrap")) byId("searchResults")?.classList.remove("open");
});

byId("mobileMenuButton")?.addEventListener("click", () => {
  const nav = byId("mobileNav");
  const open = nav.classList.toggle("open");
  byId("mobileMenuButton").setAttribute("aria-expanded",String(open));
});
byId("countryFilter")?.addEventListener("input", (e) => renderCountries(e.target.value,byId("continentFilter").value));
byId("continentFilter")?.addEventListener("change", (e) => renderCountries(byId("countryFilter").value,e.target.value));

const globalSearch = byId("globalSearch");
const searchResults = byId("searchResults");
function updateSuggestions() {
  const q = globalSearch.value.trim().toLowerCase();
  if (!q) { searchResults.classList.remove("open"); return; }
  const countries = countryData.filter((c) => c.name.toLowerCase().includes(q)).slice(0,5);
  const staticTopics = ["Constitutional rights","Freedom of expression","Data protection","Citizenship and nationality","State constitutions","Right to education"];
  const topics = staticTopics.filter((t) => t.toLowerCase().includes(q)).slice(0,4);
  const items = [
    ...countries.map((c) => ({title:c.name,sub:c.region + " · jurisdiction directory"})),
    ...topics.map((t) => ({title:t,sub:"Legal topic research"}))
  ].slice(0,7);
  searchResults.innerHTML = items.length ? items.map((item) => `<button class="search-result" type="button" data-search-choice="${item.title}"><span>${item.title}<small>${item.sub}</small></span><span>↗</span></button>`).join("") : '<div class="search-result">No directory match. Press Search to ask the AI research assistant.</div>';
  searchResults.classList.add("open");
}
globalSearch?.addEventListener("input",updateSuggestions);
globalSearch?.addEventListener("keydown",(e)=>{if(e.key==="Enter"){e.preventDefault();runSearch(globalSearch.value);searchResults.classList.remove("open");}});
byId("searchButton")?.addEventListener("click",()=>{runSearch(globalSearch.value);searchResults.classList.remove("open");});
searchResults?.addEventListener("click",(e)=>{const item=e.target.closest("[data-search-choice]");if(item)runSearch(item.dataset.searchChoice);searchResults.classList.remove("open");});
byId("quickAskForm")?.addEventListener("submit",(e)=>{e.preventDefault();submitQuestion(byId("quickQuestion").value);byId("quickQuestion").value="";});
byId("chatForm")?.addEventListener("submit",(e)=>{e.preventDefault();submitQuestion(byId("chatInput").value,byId("jurisdictionInput").value);});
byId("clearChat")?.addEventListener("click",()=>{
  byId("chatMessages").innerHTML = '<div class="assistant-message"><div class="assistant-avatar">✳</div><div class="message-content"><div class="message-author">ATLAS INTELLIGENCE · PREVIEW</div><div class="message-bubble"><h3>What would you like to find out?</h3><p>Ask about any country, state, constitution, law or legal system.</p><p class="message-small">Live legal research is not connected yet. No placeholder legal answers will be generated.</p></div></div></div>';
  toast("Research conversation cleared.");
});
byId("startCompare")?.addEventListener("click",()=>{
  const a=byId("compareA").value,b=byId("compareB").value,topic=byId("compareTopic").value.trim();
  if(a===b){toast("Choose two different jurisdictions to compare.");return;}
  if(!topic){toast("Enter a legal topic for the comparison.");return;}
  toast("Comparison setup saved in this preview. Verified legal texts are not connected yet.");
});
byId("accountButton")?.addEventListener("click",()=>showPage("account"));

const themeButton=byId("themeButton");
function applyTheme(theme){
  const resolved=theme==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):theme;
  document.documentElement.dataset.theme=resolved;
  document.documentElement.dataset.themeChoice=theme;
  themeButton?.setAttribute("aria-label","Appearance: "+theme+". Click to change.");
  themeButton?.setAttribute("title","Appearance: "+theme+" (click to change)");
  themeButton.querySelector(".theme-glyph").textContent=theme==="dark"?"☾":theme==="light"?"☀":"◐";
}
let themeChoice="system";
try{themeChoice=localStorage.getItem("atlas-theme")||"system";}catch{}
applyTheme(themeChoice);
themeButton?.addEventListener("click",()=>{
  themeChoice=themeChoice==="system"?"dark":themeChoice==="dark"?"light":"system";
  try{localStorage.setItem("atlas-theme",themeChoice);}catch{}
  applyTheme(themeChoice);
  toast("Appearance: "+themeChoice+".");
});
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change",()=>{if(themeChoice==="system")applyTheme("system");});
byId("footerYear").textContent=new Date().getFullYear();
renderCountries();
renderTopics();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
