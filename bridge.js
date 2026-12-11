// Free-plan prototype: trusted administrator browser processes employee requests.
export function projection(d){return {sid:d.sessions.find(s=>!s.end)?.id||null,products:d.products.filter(p=>!p.archived).map(({id,name,price,stock})=>({id,name,price,available:stock===null||stock>0})),orders:d.orders.filter(o=>!o.closed&&!o.cancelled&&!o.mergedInto&&!o.deferred).map(o=>({id:o.id,name:o.name,items:o.items.map(({pid,name,price,qty})=>({pid,name,price,qty}))}))};}
export function applyRequest(d,r,w){
 const s=d.sessions.find(s=>!s.end), a=r.args, stamp=new Date().toISOString(), date=s?.date;
 if(!w.active||w.adminUid!==r.adminUid||!s||s.id!==r.sid)throw Error('Expediente ou acesso encerrado');
 const find=k=>d.orders.find(o=>o.id===k&&!o.closed&&!o.cancelled&&!o.mergedInto&&!o.deferred);
 const o=find(a.id), p=d.products.find(p=>p.id===a.pid&&!p.archived), actor={uid:r.uid,name:w.name};
 const name=()=>{if(typeof a.name!=='string'||!a.name.trim()||a.name.length>120)throw Error('Nome invalido');return a.name.trim()};
 if(r.op==='order'){d.orders.push({id:crypto.randomUUID(),sid:s.id,date,name:name(),items:[],openedBy:actor});return;}
 if(!o)throw Error('Comanda indisponivel');
 if(r.op==='rename'){o.name=name();return;}
 if(r.op==='join'){const source=find(a.source);if(!source||source===o||source.parent||o.parent||d.orders.some(x=>x.parent===source.id||x.parent===o.id))throw Error('Uniao indisponivel');for(const i of source.items)o.items.push({...i,originOrderId:i.originOrderId||source.id,originName:i.originName||source.name});source.mergedInto=o.id;source.mergedAt=stamp;return;}
 if(r.op==='plus'){if(!p||p.stock!==null&&p.stock<1)throw Error('Produto indisponivel');o.items.push({pid:p.id,name:p.name,price:p.price,cost:p.cost??null,qty:1,date,sid:s.id,addedBy:actor});if(p.stock!==null)p.stock--;return;}
 if(r.op==='minus'){const i=o.items.filter(i=>i.pid===a.pid).at(-1);if(!i)throw Error('Item indisponivel');const product=d.products.find(p=>p.id===i.pid);if(product&&product.stock!==null)product.stock++;i.qty--;o.items=o.items.filter(i=>i.qty>0);return;}
 if(r.op==='pay'){const amounts=a.amounts;if(!Array.isArray(amounts)||amounts.length!==3||amounts.some(x=>!Number.isSafeInteger(x)||x<0))throw Error('Pagamento invalido');const total=o.items.reduce((n,i)=>n+i.price*i.qty,0)-(o.payments||[]).reduce((n,p)=>n+p.amount,0);if(!o.items.length||amounts.reduce((n,x)=>n+x,0)!==total)throw Error('Valor incorreto');o.payments=[...(o.payments||[]),...amounts.map((amount,i)=>({amount,method:['Pix','Dinheiro','Cartão'][i],date,at:stamp,receivedBy:actor})).filter(p=>p.amount>0)];o.closed=stamp;o.paymentAt=stamp;o.paidBy=actor;o.deferred=false;return;}
 throw Error('Operacao invalida');
}
