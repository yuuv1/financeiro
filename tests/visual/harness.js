const puppeteer=require('puppeteer-core');
const chromium=require('@sparticuz/chromium').default;
const scen=process.argv[2]||'normal';
const tabs=(process.argv[3]||'inicio,fluxo,recorrentes,relatorios').split(',');
const URL='http://localhost:8080/index.html';
const EXP=(n,a,c,cat,due,st,extra)=>Object.assign({id:'e'+Math.random().toString(36).slice(2,8),name:n,amount:a,color:c,category:cat,categoryName:cat,dueDate:due,status:st,paymentDate:st==='paid'?due:null,notes:''},extra||{});
const seeds={
 normal:{rev:12500,exp:[
   EXP('Aluguel & Condomínio',2400,'#2563EB','Moradia','2026-12-05','paid'),
   EXP('Invest.',1500,'#06B6D4','Invest.','2026-12-06','paid'),
   EXP('Mercado',1200,'#10B981','Mercado','2026-12-07','paid'),
   EXP('Carro',800,'#8B5CF6','Transp.','2026-12-08','paid'),
   EXP('Lazer',450,'#F43F5E','Lazer','2026-12-09','paid'),
   EXP('Energia Elétrica',350,'#F97316','Utilidades','2026-12-10','pending'),
   EXP('Saúde',320,'#6B7280','Saúde','2026-12-12','paid')]},
 estourado:{rev:10000,exp:[
   EXP('Aluguel & Condomínio',2400,'#2563EB','Moradia','2026-12-05','paid'),
   EXP('Cartão',1800,'#EF4444','Cartão','2026-12-10','pending'),
   EXP('Mercado',1400,'#10B981','Mercado','2026-12-07','paid'),
   EXP('Invest.',1500,'#06B6D4','Invest.','2026-12-06','paid'),
   EXP('Carro',1200,'#8B5CF6','Transp.','2026-12-08','paid'),
   EXP('Lazer',850,'#F43F5E','Lazer','2026-12-09','paid'),
   EXP('Seguros',600,'#1E3A8A','Seguros','2026-12-11','paid'),
   EXP('Energia',450,'#F97316','Utilidades','2026-12-12','pending')]}
};
(async()=>{
 const s=seeds[scen];
 const db={schemaVersion:1,settings:{privacyHidden:false,autoCloseMonth:false,initialSavedBalance:9650,lastClosedMonth:null,activeMonth:'2026-12',theme:'light'},
  categories:[],recurringRevenues:[],recurringExpenses:[],installmentPlans:[],months:{}};
 db.months['2026-12']={key:'2026-12',status:'open',revenues:[{id:'r1',name:'Salário',amount:s.rev,day:5,dueDate:'2026-12-05',status:'paid'}],expenses:s.exp};
 const browser=await puppeteer.launch({args:[...chromium.args,'--lang=pt-BR'],executablePath:await chromium.executablePath(),headless:'shell'});
 const page=await browser.newPage();
 await page.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
 const errs=[]; page.on('pageerror',e=>errs.push(e.message));
 await page.goto(URL,{waitUntil:'domcontentloaded'});
 
 await page.evaluate((d)=>{localStorage.clear();localStorage.setItem('cashflow:data:v1',JSON.stringify(d));},db);
   await page.addStyleTag({content:"@font-face{font-family:'Inter';font-weight:400;src:url('http://127.0.0.1:8090/inter-latin-400-normal.woff2') format('woff2');}@font-face{font-family:'Inter';font-weight:500;src:url('http://127.0.0.1:8090/inter-latin-500-normal.woff2') format('woff2');}@font-face{font-family:'Inter';font-weight:600 700;src:url('http://127.0.0.1:8090/inter-latin-700-normal.woff2') format('woff2');}"});
for(const t of tabs){
  await page.goto(URL+'#'+t,{waitUntil:'networkidle0'});
  await page.reload({waitUntil:'networkidle0'});
  await page.evaluate((t)=>{const b=document.querySelector('.bottom-nav__item[data-tab="'+t+'"]'); if(b) b.click();},t);
  await new Promise(r=>setTimeout(r,700));
  await page.addStyleTag({content:'#toastWrap{display:none!important}'});
  await page.evaluate(()=>Promise.all([document.fonts.load('400 16px Inter'),document.fonts.load('700 16px Inter')]).then(()=>document.fonts.ready));
  await new Promise(r=>setTimeout(r,400));
  await page.screenshot({path:'/tmp/shots/m-'+scen+'-'+t+'.png'});
 }
 console.log('OK',scen,'errors:',JSON.stringify(errs.slice(0,3)));
 await browser.close();
})().catch(e=>{console.log('ERR',e.message);process.exit(1)});
