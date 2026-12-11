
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
        !o.mergedInto &&
        !o.deferred
      )
      .map(o => ({

        id:o.id,
        name:o.name,

        paidTotal:(o.payments || [])
          .reduce((n,p) => n + p.amount,0),

        items:o.items.map(({pid,name,price,qty}) => ({
          pid,
          name,
          price,
          qty
        }))

      }))

  };

}

export function applyRequest(d,r,w){

  const s = d.sessions.find(s => !s.end);
  const a = r.args;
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
    !o.mergedInto &&
    !o.deferred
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

  if(r.op === 'join'){

    const source = find(a.source);

    if(
      !source ||
      source === o ||
      source.parent ||
      o.parent ||
      d.orders.some(x =>
        x.parent === source.id ||
        x.parent === o.id
      )
    ){
      throw Error('União indisponível');
    }

    for(const i of source.items){

      o.items.push({

        ...i,

        originOrderId:
          i.originOrderId || source.id,

        originName:
          i.originName || source.name

      });

    }

    source.mergedInto = o.id;
    source.mergedAt = stamp;

    return;

  }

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
      .filter(i => i.pid === a.pid)
      .at(-1);

    if(!i){

      throw Error('Item indisponível');

    }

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

    if(received < total){

      throw Error(
        'Falta pagar R$ ' +
        ((total - received) / 100)
          .toFixed(2)
          .replace('.',',')
      );

    }

    // Calcula o troco

    const change = received - total;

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

    // Finaliza a comanda

    o.closed = stamp;
    o.paymentAt = stamp;
    o.paidBy = actor;
    o.deferred = false;

    return;

  }

  throw Error('Operação inválida');

}
