const V="sppg-v7",CORE=["./xlsx.mini.min.js","./","./index.html","./manifest.webmanifest","./icon-192.png","./icon-512.png","./maskable-512.png","./apple-touch-icon.png","./img/hero-dashboard.webp","./img/hero-sppg.webp","./img/hero-pc.webp","./img/hero-monitoring.webp","./img/hero-keuangan.webp"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const r=e.request;if(r.method!=="GET")return;
  const u=new URL(r.url),same=u.origin===location.origin;
  if(/(^|\.)googleapis\.com$|(^|\.)gstatic\.com$|(^|\.)firebaseio\.com$|(^|\.)firebasestorage\.app$/.test(u.hostname))return; // jangan cache trafik Firebase/Firestore
  if(r.mode==="navigate"||(same&&u.pathname.endsWith("index.html"))){
    // jaringan dulu supaya update langsung muncul, cadangan dari cache saat offline
    e.respondWith(fetch(r).then(res=>{const cp=res.clone();caches.open(V).then(c=>c.put("./index.html",cp));return res}).catch(()=>caches.match("./index.html")));return}
  // aset lain (ikon, font Google): cache dulu, perbarui di belakang
  e.respondWith(caches.match(r).then(hit=>{const net=fetch(r).then(res=>{if(res&&(res.ok||res.type==="opaque")){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>hit);return hit||net}))});

// notifikasi dari server
self.addEventListener("push",e=>{
  let d={};try{d=e.data.json().data||{}}catch(x){}
  e.waitUntil(self.registration.showNotification(d.title||"SPPG",{body:d.body||"Ada pembaruan",icon:"./icon-192.png",tag:(d.tag||"sppg")+"-"+Date.now(),renotify:true,vibrate:[200,100,200],data:{url:d.url||"./index.html"}}))});
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  const url=new URL(e.notification.data.url,self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(l=>{const c=l.find(x=>x.url.startsWith(self.registration.scope));return c?c.focus().then(w=>w.navigate(url).catch(()=>{})):clients.openWindow(url)}))});
