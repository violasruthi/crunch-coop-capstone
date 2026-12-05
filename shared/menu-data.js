(function (root) {
"use strict";
var SPICE={g:"Spice level",c:[{l:"Mild",p:0},{l:"Hot",p:0},{l:"Extra hot",p:0}]};
var SIZE={g:"Size",c:[{l:"Regular",p:0},{l:"Large",p:40}]};
var DIPS=[{l:"Garlic dip",p:20},{l:"Peri-peri dip",p:20},{l:"Cheese slice",p:25}];
var CATS=["Combos","Chicken","Burgers","Wraps","Sides","Drinks","Desserts"];
var TONE={Combos:"#FF6B2C",Chicken:"#E8A317",Burgers:"#C2562A",Wraps:"#6BA84F",Sides:"#F2C230",Drinks:"#3A9BD9",Desserts:"#D96BA0"};
var MENU=[
{id:"c1",cat:"Combos",name:"Solo Crunch Combo",price:299,veg:false,tag:"Best seller",d:"2 pc fried chicken, regular fries and a drink.",o:[SPICE],a:DIPS},
{id:"c2",cat:"Combos",name:"Duo Feast",price:649,veg:false,d:"4 pc chicken, 2 burgers, large fries and 2 drinks.",o:[SPICE],a:DIPS},
{id:"c3",cat:"Combos",name:"Veggie Meal",price:249,veg:true,d:"Veg crisp burger, regular fries and a drink.",o:[],a:DIPS},
{id:"c4",cat:"Combos",name:"Paneer Power Box",price:329,veg:true,tag:"New",d:"Paneer crunch burger, peri-peri fries and a chilled drink.",o:[SPICE],a:DIPS},
{id:"c5",cat:"Combos",name:"Garden Crunch Feast",price:449,veg:true,d:"Two veggie burgers, golden nuggets, large fries and two drinks.",o:[],a:DIPS},
{id:"c6",cat:"Combos",name:"Chicken Tenders Box",price:399,veg:false,tag:"New",d:"Three crispy tenders, seasoned fries, slaw and a drink.",o:[SPICE],a:DIPS},
{id:"k1",cat:"Chicken",name:"Crunch Bucket (8 pc)",price:699,veg:false,tag:"Share",d:"Eight pieces in our 11-spice crunchy coating.",o:[SPICE],a:DIPS},
{id:"k2",cat:"Chicken",name:"Family Bucket (12 pc)",price:949,veg:false,d:"Twelve pieces plus two large sides to share.",o:[SPICE],a:DIPS},
{id:"k3",cat:"Chicken",name:"Hot Wings (6 pc)",price:219,veg:false,d:"Glazed wings with a slow, building heat.",o:[SPICE],a:DIPS},
{id:"k4",cat:"Chicken",name:"Tender Strips (5 pc)",price:259,veg:false,d:"Boneless strips, juicy inside and crisp outside.",o:[SPICE],a:DIPS},
{id:"k5",cat:"Chicken",name:"Popcorn Bites",price:179,veg:false,d:"Bite-size chicken in a paper cone.",o:[SPICE,SIZE],a:DIPS},
{id:"k6",cat:"Chicken",name:"Peri-Peri Drumsticks (3 pc)",price:319,veg:false,d:"Juicy drumsticks tossed with smoky peri-peri seasoning.",o:[SPICE],a:DIPS},
{id:"k7",cat:"Chicken",name:"Smoky BBQ Wings (6 pc)",price:279,veg:false,d:"Crispy wings coated in a sticky, smoky BBQ glaze.",o:[SPICE],a:DIPS},
{id:"b1",cat:"Burgers",name:"Zinger Crunch Burger",price:189,veg:false,tag:"Hot",d:"Spicy fillet, lettuce and mayo in a toasted bun.",o:[SPICE],a:[{l:"Cheese slice",p:25},{l:"Extra patty",p:80}]},
{id:"b2",cat:"Burgers",name:"Double Stack Burger",price:269,veg:false,d:"Two fillets, cheese, pickles and house sauce.",o:[SPICE],a:[{l:"Cheese slice",p:25}]},
{id:"b3",cat:"Burgers",name:"Veg Crisp Burger",price:149,veg:true,d:"Crispy veggie patty with cool mint mayo.",o:[],a:[{l:"Cheese slice",p:25}]},
{id:"b4",cat:"Burgers",name:"Paneer Crunch Burger",price:169,veg:true,d:"Masala-crusted paneer, onions and tangy sauce.",o:[SPICE],a:[{l:"Cheese slice",p:25}]},
{id:"b5",cat:"Burgers",name:"Tandoori Paneer Stack",price:209,veg:true,tag:"New",d:"Tandoori paneer, crunchy lettuce and mint yogurt sauce.",o:[SPICE],a:[{l:"Cheese slice",p:25}]},
{id:"b6",cat:"Burgers",name:"Smoky BBQ Chicken Burger",price:229,veg:false,d:"Crispy chicken, smoky BBQ sauce, slaw and pickles.",o:[SPICE],a:[{l:"Cheese slice",p:25},{l:"Extra patty",p:80}]},
{id:"w1",cat:"Wraps",name:"Chicken Twister",price:169,veg:false,d:"Crispy strips, slaw and sauce in a warm tortilla.",o:[SPICE],a:[{l:"Extra strips",p:60}]},
{id:"w2",cat:"Wraps",name:"Veg Twister",price:139,veg:true,d:"Corn, beans and crunchy slaw, rolled tight.",o:[],a:[{l:"Cheese slice",p:25}]},
{id:"w3",cat:"Wraps",name:"Paneer Tikka Wrap",price:189,veg:true,d:"Charred paneer tikka, peppers and mint slaw in a warm wrap.",o:[SPICE],a:[{l:"Extra paneer",p:55}]},
{id:"w4",cat:"Wraps",name:"Chicken Tikka Wrap",price:199,veg:false,d:"Tandoori chicken, crisp onions and cooling mint sauce.",o:[SPICE],a:[{l:"Extra chicken",p:65}]},
{id:"s1",cat:"Sides",name:"Salted Fries",price:99,veg:true,d:"Skin-on fries, hot from the fryer.",o:[SIZE],a:[{l:"Cheese sauce",p:30},{l:"Peri-peri dust",p:10}]},
{id:"s2",cat:"Sides",name:"Creamy Coleslaw",price:69,veg:true,d:"Cabbage and carrot in a light creamy dressing.",o:[SIZE],a:[]},
{id:"s3",cat:"Sides",name:"Mac Cheese Bites",price:129,veg:true,d:"Golden cheesy macaroni nuggets with a dip.",o:[],a:DIPS},
{id:"s4",cat:"Sides",name:"Butter Corn Cup",price:79,veg:true,d:"Sweet corn tossed in butter and pepper.",o:[SIZE],a:[]},
{id:"s5",cat:"Sides",name:"Crispy Paneer Pops",price:159,veg:true,d:"Crunchy paneer bites with a cool mint dip.",o:[],a:DIPS},
{id:"s6",cat:"Sides",name:"Masala Veg Nuggets",price:129,veg:true,d:"Golden vegetable nuggets with a warm masala crumb.",o:[],a:DIPS},
{id:"s7",cat:"Sides",name:"Chicken Cheese Bites",price:179,veg:false,d:"Crispy chicken bites with a gooey cheese centre.",o:[SPICE],a:DIPS},
{id:"d1",cat:"Drinks",name:"Fizzy Cola",price:69,veg:true,d:"Ice-cold cola over crushed ice.",o:[SIZE],a:[]},
{id:"d2",cat:"Drinks",name:"Lemon Iced Tea",price:89,veg:true,d:"Fresh lemon and black tea, lightly sweet.",o:[SIZE],a:[]},
{id:"d3",cat:"Drinks",name:"Mango Shake",price:139,veg:true,d:"Thick Alphonso mango shake.",o:[SIZE],a:[]},
{id:"e1",cat:"Desserts",name:"Choco Lava Cake",price:99,veg:true,d:"Warm cake with a molten chocolate centre.",o:[],a:[{l:"Ice cream scoop",p:40}]},
{id:"e2",cat:"Desserts",name:"Soft Serve Cup",price:59,veg:true,d:"Vanilla soft serve with a chocolate drizzle.",o:[],a:[{l:"Choco chips",p:15}]}
];
var FOOD_IMAGES={
 chicken:"https://images.unsplash.com/photo-1562967914-608f82629710?auto=format&fit=crop&w=800&q=80",
 chickenAlt:"https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=800&q=80",
 burger:"https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80",
 vegBurger:"https://images.unsplash.com/photo-1520072959219-c595dc870360?auto=format&fit=crop&w=800&q=80",
 wrap:"https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=800&q=80",
 fries:"https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80",
 salad:"https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=800&q=80",
 drink:"https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=800&q=80",
 dessert:"https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80"
};
MENU.forEach(function(item,index){
 if(item.cat==="Combos")item.image=item.veg?FOOD_IMAGES.salad:FOOD_IMAGES.chicken;
 else if(item.cat==="Chicken")item.image=index%2?FOOD_IMAGES.chickenAlt:FOOD_IMAGES.chicken;
 else if(item.cat==="Burgers")item.image=item.veg?FOOD_IMAGES.vegBurger:FOOD_IMAGES.burger;
 else if(item.cat==="Wraps")item.image=FOOD_IMAGES.wrap;
 else if(item.cat==="Sides")item.image=item.veg?FOOD_IMAGES.fries:FOOD_IMAGES.chickenAlt;
 else if(item.cat==="Drinks")item.image=FOOD_IMAGES.drink;
 else if(item.cat==="Desserts")item.image=FOOD_IMAGES.dessert;
});
var PROMOS={
 CRUNCH10:{t:"10% off, up to ₹150 (min ₹299)",min:299,kind:"percent"},
 FIRST50:{t:"₹50 off (min ₹250)",min:250,kind:"fixed",amount:50},
 FREESHIP:{t:"Free delivery (min ₹399)",min:399,kind:"shipping"}
};
var data={menu:MENU,categories:CATS,tones:TONE,promos:PROMOS,gst:0.05,freeDeliveryAt:499,deliveryFee:39};
if(typeof module!=="undefined"&&module.exports)module.exports=data;
else root.CRUNCH_DATA=data;
})(typeof globalThis!=="undefined"?globalThis:this);
