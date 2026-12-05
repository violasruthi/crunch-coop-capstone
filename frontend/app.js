(function(){
"use strict";
/* ---------- data ---------- */
var DATA=window.CRUNCH_DATA,MENU=DATA.menu,CATS=DATA.categories,TONE=DATA.tones,PROMOS=DATA.promos;
var GST=DATA.gst,FREE_DELIVERY_AT=DATA.freeDeliveryAt,DELIVERY_FEE=DATA.deliveryFee;

/* ---------- state ---------- */
function load(k,d){try{var v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}}
function save(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
var S={view:"menu",cat:"All",q:"",diet:"all",sort:"featured",favorites:load("cc_favorites",[]),favoritesOnly:false,
  mode:load("cc_mode","delivery"),cart:load("cc_cart",[]),orders:[],
  promo:load("cc_promo",null),step:"cart",drawer:false,modal:null,errors:{},promoMsg:"",lastOrder:null,
  apiError:null,saving:false,submitError:"",user:null,authOpen:false,authMode:"login",authBusy:false,authError:"",
  authForm:{name:"",email:"",password:""},payments:{cod:true,razorpay:false,stripe:false},
  form:load("cc_form",{name:"",phone:"",address:"",pay:"cod",note:""})};
var $=function(s){return document.querySelector(s)};
var money=function(n){return "₹"+Math.round(n).toLocaleString("en-IN")};
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function item(id){return MENU.filter(function(m){return m.id===id})[0]}
function persist(){save("cc_cart",S.cart);save("cc_promo",S.promo);save("cc_mode",S.mode);save("cc_form",S.form)}
if(!["cod","razorpay","stripe"].includes(S.form.pay))S.form.pay="cod";

/* ---------- pricing ---------- */
function unitPrice(it,sel,add){
  var p=it.price;
  (it.o||[]).forEach(function(g,gi){p+=g.c[sel[gi]||0].p});
  (add||[]).forEach(function(ai){p+=it.a[ai].p});
  return p;
}
function describe(it,sel,add){
  var parts=[];
  (it.o||[]).forEach(function(g,gi){parts.push(g.c[sel[gi]||0].l)});
  (add||[]).forEach(function(ai){parts.push("+ "+it.a[ai].l)});
  return parts.join(", ");
}
function totals(cart,mode,promoCode){
  var sub=0;cart.forEach(function(l){var it=item(l.id);sub+=unitPrice(it,l.sel,l.add)*l.qty});
  var pr=promoCode?PROMOS[promoCode]:null, disc=0, freeShip=false;
  if(pr&&sub>=pr.min){
    if(pr.kind==="percent")disc=Math.min(Math.round(sub*.1),150);
    if(pr.kind==="fixed")disc=pr.amount;
    if(pr.kind==="shipping")freeShip=true;
  }
  var ship=0;
  if(mode==="delivery"&&sub>0&&sub<FREE_DELIVERY_AT&&!freeShip)ship=DELIVERY_FEE;
  var tax=Math.round((sub-disc)*GST);
  return {sub:sub,disc:disc,ship:ship,tax:tax,total:sub-disc+ship+tax,applied:!!pr&&sub>=pr.min};
}
function count(){return S.cart.reduce(function(n,l){return n+l.qty},0)}

/* ---------- art ---------- */
function art(cat){
  var a={
  Chicken:'<svg viewBox="0 0 120 90"><g transform="rotate(-30 60 45)"><ellipse cx="50" cy="42" rx="30" ry="24" fill="#D98A1C"/><ellipse cx="46" cy="38" rx="24" ry="18" fill="#F0A92A"/><rect x="74" y="38" width="30" height="8" rx="4" fill="#F7EBD2"/><circle cx="106" cy="38" r="6" fill="#F7EBD2"/><circle cx="106" cy="48" r="6" fill="#F7EBD2"/></g></svg>',
  Burgers:'<svg viewBox="0 0 120 90"><path d="M16 38c0-18 20-26 44-26s44 8 44 26z" fill="#E39A3B"/><rect x="14" y="40" width="92" height="8" rx="4" fill="#5FAE49"/><rect x="12" y="50" width="96" height="12" rx="6" fill="#6B3A22"/><path d="M14 64h92v4c0 8-8 12-16 12H30c-8 0-16-4-16-12z" fill="#E39A3B"/><circle cx="40" cy="26" r="2" fill="#F7EBD2"/><circle cx="62" cy="21" r="2" fill="#F7EBD2"/><circle cx="82" cy="27" r="2" fill="#F7EBD2"/></svg>',
  Wraps:'<svg viewBox="0 0 120 90"><g transform="rotate(-25 60 45)"><rect x="16" y="24" width="88" height="42" rx="21" fill="#EBD9B0"/><rect x="62" y="24" width="42" height="42" rx="21" fill="#F6EACB"/><circle cx="90" cy="45" r="9" fill="#5FAE49"/><circle cx="90" cy="45" r="4" fill="#E8A317"/></g></svg>',
  Sides:'<svg viewBox="0 0 120 90"><g fill="#F2C230"><rect x="34" y="8" width="9" height="46" rx="3" transform="rotate(-10 38 30)"/><rect x="46" y="4" width="9" height="50" rx="3"/><rect x="58" y="8" width="9" height="46" rx="3" transform="rotate(6 62 30)"/><rect x="70" y="6" width="9" height="48" rx="3" transform="rotate(14 74 30)"/></g><path d="M30 46h60l-6 36H36z" fill="#E4472B"/><rect x="30" y="46" width="60" height="6" fill="#B93220"/></svg>',
  Drinks:'<svg viewBox="0 0 120 90"><rect x="62" y="4" width="5" height="30" rx="2" fill="#E4472B" transform="rotate(10 64 20)"/><path d="M34 26h52l-6 58H40z" fill="#fff" opacity=".92"/><path d="M36 40h48l-4 44H40z" fill="#B5502A"/><rect x="30" y="20" width="60" height="8" rx="4" fill="#E4472B"/></svg>',
  Desserts:'<svg viewBox="0 0 120 90"><path d="M40 46h40l-20 38z" fill="#E4B26A"/><circle cx="60" cy="36" r="22" fill="#F8E9D2"/><circle cx="48" cy="30" r="12" fill="#F4C7DA"/><circle cx="74" cy="32" r="11" fill="#8B5A3C"/><circle cx="60" cy="12" r="6" fill="#E4472B"/></svg>',
  Combos:'<svg viewBox="0 0 120 90"><path d="M26 34h68l-8 50H34z" fill="#E4472B"/><path d="M26 34h68v8H26z" fill="#B93220"/><ellipse cx="42" cy="26" rx="14" ry="12" fill="#F0A92A"/><ellipse cx="62" cy="20" rx="14" ry="13" fill="#E39A3B"/><ellipse cx="82" cy="27" rx="13" ry="11" fill="#F0A92A"/><rect x="48" y="52" width="24" height="16" rx="8" fill="#fff" opacity=".9"/></svg>'};
  return a[cat]||a.Chicken;
}

/* ---------- views ---------- */
function filtered(){
  var q=S.q.trim().toLowerCase();
  return MENU.filter(function(m){
    return (S.cat==="All"||m.cat===S.cat)&&
      (S.diet==="all"||(S.diet==="veg"?m.veg:!m.veg))&&
      (!S.favoritesOnly||S.favorites.indexOf(m.id)>-1)&&
      (!q||(m.name+" "+m.d+" "+m.cat).toLowerCase().indexOf(q)>-1);
  });
}
function renderMain(){
  var el=$("#main");
  if(S.view==="orders"){el.innerHTML=(S.apiError?'<div class="empty" role="alert">'+esc(S.apiError)+'</div>':"")+ordersHTML();return}
  var tabs=["All"].concat(CATS).map(function(c){return '<button class="tab" data-a="cat" data-c="'+c+'" aria-pressed="'+(S.cat===c)+'">'+c+'</button>'}).join("");
  var diets=[["all","All"],["veg","Veg"],["nonveg","Non-veg"]].map(function(d){
    return '<button class="tab" data-a="diet" data-diet="'+d[0]+'" aria-pressed="'+(S.diet===d[0])+'">'+d[1]+'</button>';
  }).join("");
  var promos=Object.keys(PROMOS).map(function(k){return '<div class="promo"><b>'+k+'</b> '+PROMOS[k].t+'</div>'}).join("");
  el.innerHTML=(S.apiError?'<div class="empty" role="alert">'+esc(S.apiError)+'</div>':"")+
   '<section class="hero"><div><h1>Hot, crunchy and at your door fast.</h1><p>Fresh chicken fried to order, plus veg burgers, wraps and sides. Delivery orders above '+money(FREE_DELIVERY_AT)+' ship free.</p><div class="promos">'+promos+'</div></div>'+
   '<svg class="hero-art" viewBox="0 0 120 90" aria-hidden="true">'+art("Combos").replace(/^<svg[^>]*>/,"").replace(/<\/svg>$/,"")+'</svg></section>'+
   '<div class="tools"><div class="tabs" role="group" aria-label="Categories">'+tabs+'</div>'+
   '<div class="controlrow"><div class="diet-filter" role="group" aria-label="Dietary preference">'+diets+'</div>'+
   '<button class="tab favorite-filter" data-a="favorites-only" aria-pressed="'+S.favoritesOnly+'">♥ Saved ('+S.favorites.length+')</button>'+
   '<label class="sort-label" for="sortMenu">Sort <select id="sortMenu"><option value="featured" '+(S.sort==="featured"?"selected":"")+'>Featured</option>'+
   '<option value="price-low" '+(S.sort==="price-low"?"selected":"")+'>Price: low to high</option>'+
   '<option value="price-high" '+(S.sort==="price-high"?"selected":"")+'>Price: high to low</option>'+
   '<option value="name" '+(S.sort==="name"?"selected":"")+'>Name</option></select></label>'+
   '<div class="search"><input id="q" type="search" placeholder="Search the menu" aria-label="Search the menu" value="'+esc(S.q)+'"></div></div></div>'+
   '<div id="grid"></div>';
  renderGrid();
}
function renderGrid(){
  var list=filtered(), g=$("#grid");
  if(!g)return;
  if(S.sort==="price-low")list.sort(function(a,b){return a.price-b.price});
  else if(S.sort==="price-high")list.sort(function(a,b){return b.price-a.price});
  else if(S.sort==="name")list.sort(function(a,b){return a.name.localeCompare(b.name)});
  if(!list.length){g.innerHTML='<div class="empty">'+(S.favoritesOnly&&!S.favorites.length?"Save a menu item with ♥ to find it here.":"Nothing matches these filters. Try changing your search or dietary preference.")+'</div>';return}
  g.className="grid";
  g.innerHTML=list.map(function(m){
    var favorite=S.favorites.indexOf(m.id)>-1;
    return '<article class="card"><div class="tile" style="--tone:'+TONE[m.cat]+'"><img class="food-image" src="'+esc(m.image)+'" alt="'+esc(m.name)+'" loading="lazy" decoding="async">'+art(m.cat)+
      '<span class="dot'+(m.veg?"":" nv")+'" title="'+(m.veg?"Vegetarian":"Non-vegetarian")+'"></span>'+(m.tag?'<span class="tag">'+m.tag+'</span>':"")+
      '<button class="favbtn" data-a="favorite" data-id="'+m.id+'" aria-label="'+(favorite?"Remove "+esc(m.name)+" from":"Save "+esc(m.name)+" to")+' favorites" aria-pressed="'+favorite+'">'+(favorite?"♥":"♡")+'</button></div>'+
      '<div class="cbody"><h3>'+esc(m.name)+'</h3><p>'+esc(m.d)+'</p><div class="crow"><span class="price num">'+money(m.price)+'</span>'+
      '<button class="btn" data-a="open" data-id="'+m.id+'">Add</button></div></div></article>';
  }).join("");
}
function ordersHTML(){
  if(S.apiError)return '<div class="empty"><h2>Order history unavailable</h2><p>Reconnect to the ordering server and refresh to view saved orders.</p></div>';
  if(!S.orders.length)return '<div class="empty"><h2>No orders yet</h2><p>Your orders and live status will show up here.</p><button class="btn" data-a="view" data-v="menu">Browse the menu</button></div>';
  var del=function(o){return o.mode==="delivery"};
  return '<h2 style="margin:24px 0 16px">My orders</h2><p class="note" style="margin:-8px 0 16px">Order confirmation and payment are shown here. Live kitchen and delivery updates are not available yet.</p><div class="orders">'+
  S.orders.map(function(o){
    var lines=o.items.map(function(l){return esc(l.name)+" × "+l.qty}).join(", ");
    return '<article class="order"><div class="ohead"><div><b>'+esc(o.id)+'</b><div class="note">'+new Date(o.createdAt).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"})+" · "+(del(o)?"Delivery":"Pickup")+'</div></div><b class="num">'+money(o.total)+'</b></div>'+
      '<div class="note">Confirmed · '+paymentLabel(o.pay,o.mode)+'</div><div class="note">'+lines+'</div>'+
      '<div><button class="btn ghost" data-a="reorder" data-id="'+esc(o.id)+'">Order again</button></div></article>';
  }).join("")+'</div>';
}

/* ---------- header / bar ---------- */
function renderChrome(){
  var n=count(), t=totals(S.cart,S.mode,S.promo&&S.promo.code).total;
  $("#cnt").textContent=n; $("#cartTotal").textContent=n?money(t):"";
  $("#navMenu").setAttribute("aria-current",S.view==="menu");
  $("#navOrders").setAttribute("aria-current",S.view==="orders");
  $("#mDel").setAttribute("aria-pressed",S.mode==="delivery");
  $("#mPick").setAttribute("aria-pressed",S.mode==="pickup");
  $("#authStatus").textContent=S.user?"Signed in · "+S.user.name:"Guest";
  $("#authButton").hidden=!!S.user;$("#logoutButton").hidden=!S.user;
  var mb=$("#mbar"); mb.style.display=(n&&S.view==="menu"&&window.matchMedia("(max-width:640px)").matches)?"block":"none";
  $("#mbtn").textContent=n?"View cart · "+n+" item"+(n>1?"s":"")+" · "+money(t):"View cart";
}

/* ---------- item modal ---------- */
function openItem(id){
  var it=item(id); S.modal={id:id,sel:(it.o||[]).map(function(){return 0}),add:[],qty:1};
  renderModal();
}
function renderModal(){
  var m=S.modal,box=$("#modal"),sc=$("#scrim");
  if(S.authOpen){renderAuthModal();return}
  if(!m){box.classList.remove("on");if(!S.drawer)sc.classList.remove("on");return}
  var it=item(m.id), unit=unitPrice(it,m.sel,m.add);
  var groups=(it.o||[]).map(function(g,gi){
    return '<fieldset><legend>'+g.g+'</legend>'+g.c.map(function(c,ci){
      return '<label class="opt"><input type="radio" name="g'+gi+'" data-a="sel" data-g="'+gi+'" data-i="'+ci+'" '+(m.sel[gi]===ci?"checked":"")+'><span>'+c.l+'</span><span class="num">'+(c.p?"+"+money(c.p):"")+'</span></label>';
    }).join("")+'</fieldset>';
  }).join("");
  var adds=(it.a&&it.a.length)?'<fieldset><legend>Add extras</legend>'+it.a.map(function(a,ai){
    return '<label class="opt"><input type="checkbox" data-a="addon" data-i="'+ai+'" '+(m.add.indexOf(ai)>-1?"checked":"")+'><span>'+a.l+'</span><span class="num">+'+money(a.p)+'</span></label>';
  }).join("")+'</fieldset>':"";
  box.innerHTML='<div class="mhead"><div><h2 id="mtitle">'+esc(it.name)+'</h2><p class="note" style="margin:6px 0 0">'+esc(it.d)+'</p></div><button class="x" data-a="close" aria-label="Close">✕</button></div>'+
   '<div class="mbody">'+groups+adds+
   '<div style="display:flex;gap:12px;align-items:center"><div class="qty"><button data-a="mq" data-d="-1" aria-label="Decrease">−</button><span class="num">'+m.qty+'</span><button data-a="mq" data-d="1" aria-label="Increase">+</button></div>'+
   '<button class="btn wide" data-a="addcart">Add to cart · <span class="num">'+money(unit*m.qty)+'</span></button></div></div>';
  box.classList.add("on");sc.classList.add("on");
}
function renderAuthModal(){
  var box=$("#modal"),sc=$("#scrim"),signup=S.authMode==="signup",f=S.authForm;
  var nameField=signup?'<div class="field"><label for="auth-name">Name</label><input id="auth-name" data-auth="name" autocomplete="name" maxlength="100" required value="'+esc(f.name)+'"></div>':"";
  box.innerHTML='<div class="mhead"><div><h2 id="mtitle">'+(signup?"Create your account":"Welcome back")+'</h2><p class="note" style="margin:6px 0 0">'+(signup?"Save your orders and check out faster.":"Sign in to see your saved orders.")+'</p></div><button class="x" data-a="close" aria-label="Close">✕</button></div>'+
    '<form class="auth-form" id="authForm">'+nameField+
    '<div class="field"><label for="auth-email">Email</label><input id="auth-email" data-auth="email" type="email" autocomplete="email" maxlength="254" required value="'+esc(f.email)+'"></div>'+
    '<div class="field"><label for="auth-password">Password</label><input id="auth-password" data-auth="password" type="password" autocomplete="'+(signup?"new-password":"current-password")+'" minlength="10" maxlength="128" required value="'+esc(f.password)+'">'+
    (signup?'<div class="note">Use at least 10 characters.</div>':"")+'</div>'+
    (S.authError?'<div class="err" role="alert">'+esc(S.authError)+'</div>':"")+
    '<button class="btn wide" type="submit" '+(S.authBusy?"disabled":"")+'>'+(S.authBusy?"Please wait…":signup?"Create account":"Sign in")+'</button>'+
    '<div class="auth-switch">'+(signup?"Already have an account?":"New to Crunch Coop?")+
    '<button type="button" data-a="auth-toggle">'+(signup?"Sign in":"Create account")+'</button></div></form>';
  box.classList.add("on");sc.classList.add("on");
}
function openAuth(){
  S.modal=null;S.authOpen=true;S.authMode="login";S.authError="";S.authForm.password="";
  renderModal();
}
async function submitAuth(){
  if(S.authBusy)return;
  S.authBusy=true;S.authError="";renderAuthModal();
  try{
    var signup=S.authMode==="signup";
    var result=await api(signup?"/api/auth/register":"/api/auth/login",{
      method:"POST",body:JSON.stringify(S.authForm)
    });
    S.user=result.user;S.authOpen=false;S.authForm.password="";S.authBusy=false;
    renderModal();
    try{
      S.orders=(await api("/api/orders")).orders;S.apiError=null;
    }catch(error){S.apiError="Signed in, but order history could not be loaded: "+error.message}
    toast(signup?"Account created. You're signed in.":"You're signed in.");
  }catch(error){
    S.authBusy=false;S.authError=error.message;renderAuthModal();
  }
  renderMain();renderChrome();
}
async function signOut(){
  try{
    await api("/api/auth/logout",{method:"POST",body:"{}"});
    S.user=null;S.authForm.password="";
    try{S.orders=(await api("/api/orders")).orders;S.apiError=null}
    catch(error){S.apiError="Signed out, but guest order history could not be loaded: "+error.message}
    toast("You're signed out.");
  }catch(error){S.apiError="Couldn't sign out: "+error.message}
  renderMain();renderChrome();
}
function addToCart(){
  var m=S.modal,key=m.id+"|"+m.sel.join(",")+"|"+m.add.slice().sort().join(",");
  var ex=S.cart.filter(function(l){return l.key===key})[0];
  if(ex)ex.qty+=m.qty;else S.cart.push({key:key,id:m.id,sel:m.sel.slice(),add:m.add.slice().sort(),qty:m.qty});
  var nm=item(m.id).name; S.modal=null; persist(); renderModal(); renderChrome(); toast(nm+" added to cart");
}

/* ---------- cart drawer ---------- */
function renderDrawer(){
  var d=$("#drawer"),sc=$("#scrim");
  d.classList.toggle("on",S.drawer);
  if(S.drawer)sc.classList.add("on");else if(!S.modal)sc.classList.remove("on");
  if(!S.drawer)return;
  var t=totals(S.cart,S.mode,S.promo&&S.promo.code), html="";
  var head=function(title){return '<div class="dhead"><h2 style="font-size:1.4rem">'+title+'</h2><button class="x" data-a="close" aria-label="Close">✕</button></div>'};
  if(S.step==="done"&&S.lastOrder){
    var o=S.lastOrder;
    d.innerHTML=head("Order placed")+'<div class="dbody"><div><div class="ok" style="font-size:1rem;font-weight:700">Thanks, '+esc(o.name.split(" ")[0])+'. We have your order.</div>'+
      '<p style="margin:8px 0 0">Order <b>'+esc(o.id)+'</b> · '+money(o.total)+'</p><p class="note">'+(o.mode==="delivery"?"Delivery to "+esc(o.address):"Pickup order")+'. Payment: '+paymentLabel(o.pay,o.mode)+'. Live order status updates are not available yet.</p></div></div>'+
      '<div class="dfoot"><button class="btn wide" data-a="track">Track my order</button><button class="btn ghost wide" data-a="close">Keep browsing</button></div>';
    return;
  }
  if(!S.cart.length){
    d.innerHTML=head("Your cart")+'<div class="dbody"><div class="empty">Your cart is empty.<br>Add something crunchy from the menu.</div></div><div class="dfoot"><button class="btn wide" data-a="close">Browse the menu</button></div>';
    return;
  }
  var sum='<div class="sum num"><div><span>Subtotal</span><span>'+money(t.sub)+'</span></div>'+
    (t.disc?'<div><span>Promo '+esc(S.promo.code)+'</span><span style="color:var(--ok)">−'+money(t.disc)+'</span></div>':"")+
    (S.mode==="delivery"?'<div><span>Delivery</span><span>'+(t.ship?money(t.ship):"Free")+'</span></div>':"")+
    '<div><span>GST (5%)</span><span>'+money(t.tax)+'</span></div><div class="total"><span>Total</span><span>'+money(t.total)+'</span></div></div>';
  if(S.step==="cart"){
    var lines=S.cart.map(function(l,i){
      var it=item(l.id),sub=describe(it,l.sel,l.add);
      return '<div class="line"><b>'+esc(it.name)+'</b><b class="num">'+money(unitPrice(it,l.sel,l.add)*l.qty)+'</b>'+(sub?'<small>'+esc(sub)+'</small>':"")+
        '<div class="qty"><button data-a="lq" data-i="'+i+'" data-d="-1" aria-label="Decrease '+esc(it.name)+'">−</button><span class="num">'+l.qty+'</span><button data-a="lq" data-i="'+i+'" data-d="1" aria-label="Increase '+esc(it.name)+'">+</button></div>'+
        '<button class="btn ghost" data-a="rm" data-i="'+i+'" style="justify-self:end;padding:6px 12px">Remove</button></div>';
    }).join("");
    var applied=S.promo&&t.applied;
    var upsell=(S.mode==="delivery"&&t.sub<FREE_DELIVERY_AT)?'<p class="note">Add '+money(FREE_DELIVERY_AT-t.sub)+' more for free delivery.</p>':"";
    d.innerHTML=head("Your cart")+'<div class="dbody">'+lines+upsell+
      '<div><div class="promoform"><input id="promoIn" placeholder="Promo code" aria-label="Promo code" value="'+(S.promo?esc(S.promo.code):"")+'"><button class="btn ghost" data-a="promo">Apply</button></div>'+
      (S.promoMsg?'<div class="'+(applied?"ok":"err")+'" style="margin-top:6px">'+esc(S.promoMsg)+'</div>':"")+'</div></div>'+
      '<div class="dfoot">'+sum+'<button class="btn wide" data-a="checkout">Checkout</button></div>';
  }else{
    var e=S.errors,f=S.form,fe=function(k){return e[k]?'<div class="err" id="e-'+k+'">'+e[k]+'</div>':""};
    var paymentChoices=[
      ["cod","Pay on "+(S.mode==="delivery"?"delivery":"pickup"),true],
      ["razorpay","Razorpay · UPI, cards and more",S.payments.razorpay],
      ["stripe","Stripe · Card payment",S.payments.stripe]
    ];
    var paymentOptions=paymentChoices.map(function(choice){
      var selected=f.pay===choice[0];
      return '<label class="opt'+(choice[2]?"":" unavailable")+'"><input type="radio" name="pay" data-f="pay" value="'+choice[0]+'" '+(selected?"checked":"")+(choice[2]?"":" disabled")+'><span>'+choice[1]+'</span>'+
        (choice[2]?"":'<span>Not configured</span>')+'</label>';
    }).join("");
    d.innerHTML=head("Checkout")+'<div class="dbody">'+
      '<div class="note">'+(S.mode==="delivery"?"Delivery":"Pickup")+' order · '+count()+' item'+(count()>1?"s":"")+'</div>'+
      (S.submitError?'<div class="err" role="alert">'+esc(S.submitError)+'</div>':"")+
      '<div class="field"><label for="f-name">Full name</label><input id="f-name" data-f="name" autocomplete="name" value="'+esc(f.name)+'">'+fe("name")+'</div>'+
      '<div class="field"><label for="f-phone">Mobile number</label><input id="f-phone" data-f="phone" inputmode="numeric" autocomplete="tel" maxlength="10" value="'+esc(f.phone)+'">'+fe("phone")+'</div>'+
      (S.mode==="delivery"?'<div class="field"><label for="f-address">Delivery address</label><textarea id="f-address" data-f="address" rows="3" autocomplete="street-address">'+esc(f.address)+'</textarea>'+fe("address")+'</div>':"")+
      '<fieldset><legend>Payment</legend>'+paymentOptions+'</fieldset>'+
      '<div class="field"><label for="f-note">Note for the kitchen (optional)</label><input id="f-note" data-f="note" maxlength="500" value="'+esc(f.note)+'"></div></div>'+
      '<div class="dfoot">'+sum+'<button class="btn wide" data-a="place" '+(S.saving?"disabled":"")+'>'+(S.saving?"Starting secure checkout…":f.pay==="cod"?"Place order · "+money(t.total):"Continue to secure payment · "+money(t.total))+'</button><button class="btn ghost wide" data-a="back">Back to cart</button></div>';
  }
}
function validate(){
  var f=S.form,e={};
  if(f.name.trim().length<2)e.name="Enter your name.";
  if(!/^[6-9]\d{9}$/.test(f.phone.trim()))e.phone="Enter a 10-digit mobile number.";
  if(S.mode==="delivery"&&f.address.trim().length<10)e.address="Enter the full delivery address (at least 10 characters).";
  S.errors=e;return !Object.keys(e).length;
}
function paymentLabel(pay,mode){
  return pay==="razorpay"?"Razorpay":pay==="stripe"?"Stripe":"pay on "+(mode==="delivery"?"delivery":"pickup");
}
function orderPayload(){
  return {
    mode:S.mode,name:S.form.name,phone:S.form.phone,address:S.form.address,pay:S.form.pay,
    note:S.form.note,promo:S.promo&&S.promo.code,
    items:S.cart.map(function(l){return {id:l.id,qty:l.qty,sel:l.sel,add:l.add}})
  };
}
function completeOrder(order){
  S.orders.unshift(order);S.orders=S.orders.slice(0,50);S.lastOrder=order;S.cart=[];S.promo=null;S.promoMsg="";S.step="done";
  S.apiError=null;S.saving=false;persist();renderDrawer();renderChrome();renderMain();
}
function ensureRazorpay(){
  if(window.Razorpay)return Promise.resolve();
  return new Promise(function(resolve,reject){
    var existing=document.querySelector('script[data-razorpay-sdk]');
    if(existing){
      if(existing.dataset.loaded==="true"){resolve();return}
      existing.addEventListener("load",resolve,{once:true});
      existing.addEventListener("error",function(){reject(new Error("Razorpay checkout could not be loaded."))},{once:true});
      return;
    }
    var script=document.createElement("script");
    script.src="https://checkout.razorpay.com/v1/checkout.js";
    script.async=true;script.dataset.razorpaySdk="true";
    script.onload=function(){script.dataset.loaded="true";resolve()};
    script.onerror=function(){reject(new Error("Razorpay checkout could not be loaded."))};
    document.head.appendChild(script);
  });
}
async function startRazorpay(){
  await ensureRazorpay();
  var checkout=await api("/api/payments/razorpay/create",{method:"POST",body:JSON.stringify(orderPayload())});
  var widget=new window.Razorpay({
    key:checkout.keyId,amount:checkout.amount,currency:checkout.currency,
    name:"Crunch Coop",description:"Secure payment for your order",
    order_id:checkout.providerOrderId,
    prefill:{name:checkout.name,email:checkout.email},
    theme:{color:"#FF6B2C"},
    handler:async function(result){
      S.saving=true;S.submitError="";renderDrawer();
      try{
        var verified=await api("/api/payments/razorpay/verify",{method:"POST",body:JSON.stringify({
          reference:checkout.reference,providerOrderId:result.razorpay_order_id,
          paymentId:result.razorpay_payment_id,signature:result.razorpay_signature
        })});
        completeOrder(verified.order);toast("Payment verified. Your order is confirmed.");
      }catch(error){S.saving=false;S.submitError=error.message;renderDrawer()}
    },
    modal:{ondismiss:function(){
      S.saving=false;S.submitError="Payment was cancelled. Your order has not been placed.";renderDrawer();
    }}
  });
  widget.open();
  S.saving=false;renderDrawer();
}
async function placeOrder(){
  if(!validate()){renderDrawer();var first=document.querySelector(".err");if(first&&first.previousElementSibling)first.previousElementSibling.focus();return}
  if(S.saving)return;
  S.saving=true;S.submitError="";renderDrawer();
  try{
    if(S.form.pay==="razorpay"){
      await startRazorpay();
    }else if(S.form.pay==="stripe"){
      var checkout=await api("/api/payments/stripe/create",{method:"POST",body:JSON.stringify(orderPayload())});
      window.location.assign(checkout.checkoutUrl);
      return;
    }else{
      var result=await api("/api/orders",{method:"POST",body:JSON.stringify(orderPayload())});
      completeOrder(result.order);
    }
  }catch(error){S.submitError=error.message}
  S.saving=false;persist();renderDrawer();renderChrome();
}

/* ---------- misc ---------- */
async function api(url,options){
  options=options||{};
  var headers=options.headers||{};
  if(options.body)headers["Content-Type"]="application/json";
  var response=await fetch(url,{method:options.method||"GET",headers:headers,body:options.body,credentials:"same-origin"});
  var body=await response.json();
  if(!response.ok)throw new Error(body.error||"The server could not complete the request.");
  return body;
}
async function loadBackend(){
  try{
    var session=await api("/api/session");
    S.user=session.user;
    var config=await api("/api/config");
    S.payments=config.payments;
    if(!S.payments[S.form.pay])S.form.pay="cod";
    persist();
    var result=await api("/api/menu");
    if(!Array.isArray(result.menu)||!result.menu.length)throw new Error("The server returned an empty menu.");
    MENU=result.menu;
    var history=await api("/api/orders");
    S.orders=history.orders;
    S.apiError=null;
  }catch(error){
    S.apiError="Ordering server unavailable: "+error.message+" Start the app with npm start, then refresh.";
  }
  renderMain();renderChrome();
  await handlePaymentReturn();
}
async function handlePaymentReturn(){
  var query=new URLSearchParams(location.search),status=query.get("payment");
  if(status==="cancel"){
    window.history.replaceState(null,"",location.pathname+location.hash);
    toast("Payment cancelled. Your cart is ready when you are.");
    return;
  }
  if(status!=="success")return;
  var sessionId=query.get("session_id");
  if(!sessionId){S.apiError="Stripe returned without a payment session. Contact support before trying again.";renderMain();return}
  try{
    var result=await api("/api/payments/stripe/verify",{method:"POST",body:JSON.stringify({sessionId:sessionId})});
    completeOrder(result.order);
    window.history.replaceState(null,"",location.pathname+location.hash);
    toast("Payment verified. Your order is confirmed.");
  }catch(error){
    S.apiError="Payment could not be confirmed: "+error.message+" Your order was not placed.";
    renderMain();
  }
}
var tt;function toast(msg){var t=$("#toast");t.textContent=msg;t.classList.add("on");clearTimeout(tt);tt=setTimeout(function(){t.classList.remove("on")},1800)}
function closeAll(){S.modal=null;S.authOpen=false;S.authError="";S.drawer=false;if(S.step==="done"||S.step==="checkout")S.step="cart";S.submitError="";renderModal();renderDrawer()}
function setView(v){S.view=v;try{history.replaceState(null,"",v==="orders"?"#orders":"#menu")}catch(e){}closeAll();renderMain();renderChrome();window.scrollTo(0,0)}

/* ---------- events ---------- */
document.addEventListener("click",function(ev){
  var b=ev.target.closest("[data-a]");if(!b)return;
  var a=b.getAttribute("data-a"),g=function(k){return b.getAttribute("data-"+k)};
  if(a==="view")setView(g("v"));
  else if(a==="auth")openAuth();
  else if(a==="auth-toggle"){S.authMode=S.authMode==="signup"?"login":"signup";S.authError="";renderAuthModal()}
  else if(a==="logout")signOut();
  else if(a==="mode"){S.mode=g("m");persist();renderChrome();renderDrawer()}
  else if(a==="cat"){S.cat=g("c");renderMain()}
  else if(a==="diet"){S.diet=g("diet");renderMain()}
  else if(a==="favorites-only"){S.favoritesOnly=!S.favoritesOnly;renderMain()}
  else if(a==="favorite"){
    var favoriteIndex=S.favorites.indexOf(g("id"));
    if(favoriteIndex>-1)S.favorites.splice(favoriteIndex,1);else S.favorites.push(g("id"));
    save("cc_favorites",S.favorites);renderMain();
  }
  else if(a==="open")openItem(g("id"));
  else if(a==="close")closeAll();
  else if(a==="mq"){S.modal.qty=Math.min(20,Math.max(1,S.modal.qty+Number(g("d"))));renderModal()}
  else if(a==="addcart")addToCart();
  else if(a==="cart"){S.drawer=true;S.step="cart";renderDrawer()}
  else if(a==="lq"){var l=S.cart[Number(g("i"))];l.qty+=Number(g("d"));if(l.qty<1)S.cart.splice(Number(g("i")),1);persist();renderDrawer();renderChrome()}
  else if(a==="rm"){S.cart.splice(Number(g("i")),1);persist();renderDrawer();renderChrome()}
  else if(a==="promo"){
    var code=($("#promoIn").value||"").trim().toUpperCase(),t0=totals(S.cart,S.mode,null),pr=PROMOS[code];
    if(!code){S.promo=null;S.promoMsg=""}
    else if(!pr){S.promo=null;S.promoMsg="That code isn't valid."}
    else if(t0.sub<pr.min){S.promo={code:code};S.promoMsg="Add "+money(pr.min-t0.sub)+" more to use "+code+"."}
    else{S.promo={code:code};S.promoMsg=code+" applied: "+pr.t+"."}
    persist();renderDrawer();renderChrome();
  }
  else if(a==="checkout"){S.step="checkout";S.errors={};S.submitError="";renderDrawer()}
  else if(a==="back"){S.step="cart";S.submitError="";renderDrawer()}
  else if(a==="place")placeOrder();
  else if(a==="track"){setView("orders")}
  else if(a==="reorder"){
    var o=S.orders.filter(function(x){return x.id===g("id")})[0];if(!o)return;
    o.items.forEach(function(l){var key=l.id+"|"+l.sel.join(",")+"|"+l.add.slice().sort().join(",");
      var ex=S.cart.filter(function(c){return c.key===key})[0];if(ex)ex.qty+=l.qty;else S.cart.push({key:key,id:l.id,sel:l.sel,add:l.add,qty:l.qty})});
    persist();renderChrome();S.drawer=true;S.step="cart";renderDrawer();
  }
});
document.addEventListener("change",function(ev){
  var t=ev.target;
  if(t.id==="sortMenu"){S.sort=t.value;renderGrid();return}
  var a=t.getAttribute("data-a");
  if(a==="sel"){S.modal.sel[Number(t.getAttribute("data-g"))]=Number(t.getAttribute("data-i"));renderModal()}
  else if(a==="addon"){var i=Number(t.getAttribute("data-i")),p=S.modal.add.indexOf(i);if(t.checked&&p<0)S.modal.add.push(i);if(!t.checked&&p>-1)S.modal.add.splice(p,1);renderModal()}
  else if(t.getAttribute("data-f")==="pay"){S.form.pay=t.value;persist();renderDrawer()}
});
document.addEventListener("input",function(ev){
  var t=ev.target;
  if(t.id==="q"){S.q=t.value;renderGrid();return}
  var authField=t.getAttribute("data-auth");
  if(authField){S.authForm[authField]=t.value;return}
  var f=t.getAttribute("data-f");
  if(f&&f!=="pay"){S.form[f]=f==="phone"?t.value.replace(/\D/g,""):t.value;if(f==="phone"&&t.value!==S.form.phone)t.value=S.form.phone;persist()}
});
document.addEventListener("submit",function(ev){
  if(ev.target.id==="authForm"){ev.preventDefault();submitAuth()}
});
document.addEventListener("error",function(ev){
  var image=ev.target;
  if(image.classList&&image.classList.contains("food-image")){
    image.hidden=true;image.parentNode.classList.add("no-image");
  }
},true);
document.addEventListener("keydown",function(ev){if(ev.key==="Escape")closeAll()});
window.addEventListener("hashchange",function(){var v=location.hash==="#orders"?"orders":"menu";if(v!==S.view){S.view=v;renderMain();renderChrome()}});
window.addEventListener("resize",renderChrome);

/* ---------- boot ---------- */
if(location.hash==="#orders")S.view="orders";
S.cart=S.cart.filter(function(l){return item(l.id)});
renderMain();renderChrome();loadBackend();
})();
