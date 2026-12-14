
// Zeus Espeteria - Ambiente de testes
// Processamento das operações dos funcionários

export function projection(d){

  return {

    sid:d.sessions.find(s => !s.end)?.id || null,

    products:d.products
      .filter(p => !p.archived)
      .map(({id,name,price,stock}) => ({
        id,
        name,
        price,
        available:stock === null || stock > 0
      })),

    orders:d.orders
      .filter(o =>
        !o.closed &&
        !o.cancelled &&
        !o.mergedInto
      )
      .map(o => ({

        id:o.id,
        name:o.name,
        date:o.date,
        deferred:!!o.deferred,
        sections:sections(o,d.orders).map(x=>({id:x.id,name:x.name,date:x.date,items:x.items.map(({pid,name,price,qty})=>({pid,name,price,qty}))})),
        canUnjoin:!(o.payments||[]).length && d.orders.some(x=>x.mergedInto===o.id) && d.orders.filter(x=>x.mergedInto===o.id).every(x=>x.joinV7&&!d.orders.some(y=>y.mergedInto===x.id)),

        paidTotal:(o.payments || [])
          .reduce((n,p) => n + p.amount,0),

        items:o.items.map(({pid,name,price,qty,sid}) => ({
          pid,
          name,
          price,
          qty,
          removable: sid === d.sessions.find(s => !s.end)?.id
        }))

      }))

  };

}

export function applyRequest(d,r,w){

  const s = d.sessions.find(s => !s.end);
  const a = r.args;
  if(!a||typeof a!=="object"||Array.isArray(a))throw Error("Solicitação inválida");
  const stamp = new Date().toISOString();
  const date = s?.date;

  if(
    !w.active ||
    w.adminUid !== r.adminUid ||
    !s ||
    s.id !== r.sid
  ){
    throw Error('Expediente ou acesso encerrado');
  }

  const find = k => d.orders.find(o =>
    o.id === k &&
    !o.closed &&
    !o.cancelled &&
    !o.mergedInto
  );

  const o = find(a.id);

  const p = d.products.find(p =>
    p.id === a.pid &&
    !p.archived
  );

  const actor = {
    uid:r.uid,
    name:w.name
  };

  const name = () => {

    if(
      typeof a.name !== 'string' ||
      !a.name.trim() ||
      a.name.length > 120
    ){
      throw Error('Nome inválido');
    }

    return a.name.trim();

  };

  // ABRIR COMANDA

  if(r.op === 'order'){

    d.orders.push({

      id:crypto.randomUUID(),
      sid:s.id,
      date,
      name:name(),
      items:[],
      openedBy:actor

    });

    return;

  }

  if(!o){
    throw Error('Comanda indisponível');
  }

  // EDITAR NOME DA COMANDA

  if(r.op === 'rename'){

    o.name = name();

    return;

  }

  // JUNTAR COMANDAS

  if(r.op==='join'){joinOrders(d,o,find(a.source),stamp);return;}
  if(r.op==='unjoin'){undoJoin(d,o);return;}

  // ADICIONAR PRODUTO

  if(r.op === 'plus'){

    if(
      !p ||
      (p.stock !== null && p.stock < 1)
    ){
      throw Error('Produto indisponível');
    }

    o.items.push({

      pid:p.id,
      name:p.name,
      price:p.price,
      cost:p.cost ?? null,
      qty:1,
      date,
      sid:s.id,
      addedBy:actor

    });

    if(p.stock !== null){

      p.stock--;

    }

    return;

  }

  // REMOVER PRODUTO

  if(r.op === 'minus'){

    const i = o.items
      .filter(i => i.pid === a.pid && i.sid === s.id)
      .at(-1);

    if(!i){

      throw Error('Item indisponível');

    }

    if(o.items.reduce((n,x)=>n+x.price*x.qty,0)-i.price < (o.payments || []).reduce((n,x)=>n+x.amount,0)) throw Error("Item já pago");

    const product = d.products.find(
      p => p.id === i.pid
    );

    if(product && product.stock !== null){

      product.stock++;

    }

    i.qty--;

    o.items = o.items.filter(
      i => i.qty > 0
    );

    return;

  }

  // PAGAMENTO COM TROCO

  if(r.op === 'pay'){

    const amounts = a.amounts;

    if(
      !Array.isArray(amounts) ||
      amounts.length !== 3 ||
      amounts.some(x =>
        !Number.isSafeInteger(x) ||
        x < 0
      )
    ){

      throw Error('Pagamento inválido');

    }

    // Total dos produtos da comanda

    const orderTotal = o.items.reduce(
      (n,i) => n + i.price * i.qty,
      0
    );

    // Pagamentos realizados anteriormente

    const alreadyPaid = (o.payments || [])
      .reduce((n,p) => n + p.amount,0);

    // Valor restante da comanda

    const total = orderTotal - alreadyPaid;

    // Valores recebidos

    const pix = amounts[0];
    const cash = amounts[1];
    const card = amounts[2];

    const received = pix + cash + card;

    if(!o.items.length){

      throw Error('A comanda está vazia');

    }

    if(
      !Number.isSafeInteger(received) ||
      !Number.isSafeInteger(total) ||
      total < 0
    ){

      throw Error('Pagamento inválido');

    }

    // Verifica se falta pagamento

    if(received < total && a.defer !== true){

      throw Error(
        'Falta pagar R$ ' +
        ((total - received) / 100)
          .toFixed(2)
          .replace('.',',')
      );

    }

    // Calcula o troco

    const change = Math.max(0, received - total);

    // O troco não pode superar
    // o valor recebido em dinheiro

    if(change > cash){

      throw Error(
        'Valor excedente em Pix ou cartão'
      );

    }

    // Desconta o troco do dinheiro recebido

    const netCash = cash - change;

    // Valores líquidos registrados na venda

    const netAmounts = [
      pix,
      netCash,
      card
    ];

    // Registra o troco separadamente

    if(change > 0){

      o.changeGiven = change;

    }

    // Registra somente o valor real da venda

    o.payments = [

      ...(o.payments || []),

      ...netAmounts.map((amount,i) => ({

        amount,

        method:[
          'Pix',
          'Dinheiro',
          'Cartão'
        ][i],

        date,
        at:stamp,
        receivedBy:actor

      })).filter(p => p.amount > 0)

    ];

    if(received < total){
      o.deferred = true;
      o.deferredAt ||= stamp;
      o.deferredDate ||= date;
      o.deferredSid ||= s.id;
      o.deferredBy = actor;
      return;
    }

    // Finaliza a comanda

    o.closed = stamp;
    o.paymentAt = stamp;
    o.paidBy = actor;
    o.deferred = false;

    return;

  }

  throw Error('Operação inválida');

}


function sections(o,orders=[]){
 const rows=new Map();
 for(const i of o.items){const oid=i.originOrderId||o.id, original=orders.find(x=>x.id===oid), date=i.date||original?.date||o.date, key=JSON.stringify([oid,date]);
 if(!rows.has(key))rows.set(key,{id:oid,name:i.originName||original?.name||o.name,date,items:[]});
 rows.get(key).items.push(i);}
 return [...rows.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
function joinOrders(d,o,source,stamp){
 if(!source||source===o||source.parent||o.parent||d.orders.some(x=>x.parent===source.id||x.parent===o.id))throw Error('União indisponível');
 for(const i of source.items)o.items.push({...i,date:i.date||source.date,originOrderId:i.originOrderId||source.id,originName:i.originName||source.name});
 o.payments=[...(o.payments||[]).map(p=>({...p,originOrderId:p.originOrderId||o.id})),...(source.payments||[]).map(p=>({...p,originOrderId:p.originOrderId||source.id}))];
 source.items=[];source.payments=[];source.mergedInto=o.id;source.mergedAt=stamp;source.joinV7=true;
 if(source.deferred&&!o.deferred){o.deferred=true;o.deferredAt=source.deferredAt||stamp;o.deferredDate=source.deferredDate||source.date;o.deferredSid=source.deferredSid||source.sid;}
}
function undoJoin(d,o){
 const children=d.orders.filter(x=>x.mergedInto===o.id);
 if(!children.length||children.some(x=>!x.joinV7)|| (o.payments||[]).length || children.some(x=>d.orders.some(y=>y.mergedInto===x.id)))throw Error('Junção não pode ser desfeita com segurança');
 for(const x of children){x.items=o.items.filter(i=>i.originOrderId===x.id);o.items=o.items.filter(i=>i.originOrderId!==x.id);delete x.mergedInto;delete x.mergedAt;delete x.joinV7;}
}

export {sections,joinOrders,undoJoin};
