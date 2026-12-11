
import {firebaseConfig} from './config.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,onSnapshot,collection,addDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const app = document.getElementById('app');
const project = initializeApp(firebaseConfig);
const auth = getAuth(project);
const db = getFirestore(project);

let worker, user, state, selected, seenSid, stop;
let busy = false; let renameOpen = false; let joinOpen = false;

const esc = s => String(s ?? '').replace(/[&<>"']/g,c => ({
  '&':'&amp;',
  '<':'&lt;',
  '>':'&gt;',
  '"':'&quot;',
  "'":'&#39;'
}[c]));

const money = n => (n / 100).toLocaleString('pt-BR',{
  style:'currency',
  currency:'BRL'
});

const total = o => o.items.reduce(
  (n,i) => n + i.price * i.qty, 0
);

function render(){
  if(!worker?.active || !state) return;

  const o = state.orders.find(o => o.id === selected);

  app.innerHTML = `
    <h2>${esc(worker.name)}</h2>

    <p>${state.sid
      ? 'Vendas abertas'
      : 'Aguardando abertura das vendas'}</p>

    ${!state.sid
      ? '<button id="out">Sair</button>'
      : busy
      ? '<p>Aguardando confirmação do administrador...</p>'
      : o
      ? `
        <button id="back" 
<button id="back" class="secondary">← Voltar</button>

<div class="row order-title" style="
  display:flex;
  align-items:center;
  justify-content:space-between;
  flex-wrap:wrap;
  gap:10px;
  margin-bottom:16px;
">
  <h2 style="margin:0">${esc(o.name)}</h2>

  <button id="toggleRename" class="secondary">
    ▤ Editar
  </button>

  <button id="toggleJoin" class="secondary">
    Juntar comanda
  </button>
</div>

${renameOpen ? `
  <form id="rename" class="card">
    <label>
      Nome da comanda
      <input
        name="name"
        required
        maxlength="120"
        value="${esc(o.name)}"
      >
    </label>

    <button class="wide">
      Salvar nome
    </button>
  </form>
` : ''}

${joinOpen ? `
  <div class="card">
    <h3>Selecionar comanda para juntar</h3>

    <small>
      Escolha uma comanda aberta.
      A união acontece ao selecionar.
    </small>

    ${state.orders
      .filter(x => x.id !== o.id)
      .map(x => `
        <div class="row join-row" style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:10px;
          padding:12px 0;
          border-bottom:1px solid #444;
        ">
          <span>
            <b>${esc(x.name)}</b><br>
            <small>
              ${money(balance(x))} · Aberta
            </small>
          </span>

          <button
            type="button"
            class="secondary"
            data-join="${esc(x.id)}"
          >
            Juntar
          </button>
        </div>
      `).join('') ||
      '<p>Nenhuma outra comanda disponível.</p>'
    }
  </div>
` : ''}

<h3>${esc(o.name)}</h3>


        ${state.products.map(p => `
          <div class="card row" style="
            display:flex;
            align-items:center;
            justify-content:space-between;
            flex-wrap:nowrap;
            gap:12px;
            padding:14px;
            margin-bottom:10px;
          ">

            <div style="flex:1;min-width:0">
              <div>${esc(p.name)}</div>
              <small style="color:#bcbcbc">
                ${money(p.price)}
              </small>
            </div>

            <div style="
              display:flex;
              align-items:center;
              gap:5px;
              flex-shrink:0;
            ">

              <button
                type="button"
                class="secondary"
                data-minus="${esc(p.id)}"
                style="
                  width:44px;
                  height:46px;
                  padding:0;
                  margin:0;
                  background:#333;
                  color:#fff;
                  border:1px solid #555;
                  border-radius:10px;
                "
              >−</button>

              <span style="
                min-width:10px;
                text-align:center;
                color:#fff;
              ">
                ${o.items
                  .filter(i => i.pid === p.id)
                  .reduce((n,i) => n + i.qty,0)}
              </span>

              <button
                type="button"
                data-plus="${esc(p.id)}"
                ${p.available ? '' : 'disabled'}
                style="
                  width:44px;
                  height:46px;
                  padding:0;
                  margin:0;
                  border-radius:10px;
                "
              >+</button>

            </div>
          </div>
        `).join('')}

        <p class="total">
          Total: ${money(balance(o))}
        </p>

        <h2>Pagamento</h2>

        <form id="pay">
          ${['Pix','Dinheiro','Cartão'].map((m,i) => `
            <label>
              ${m}
              <input
                type="number"
                min="0"
                step="0.01"
                name="p${i}"
                value="0"
              >
            </label>
          `).join('')}

          <p id="received" style="
            font-size:18px;
            font-weight:bold;
          "></p>

          <p id="remaining" aria-live="polite" style="
            font-size:20px;
            font-weight:bold;
          "></p>

          <button class="wide" disabled>
            Fechar comanda
          </button>
        </form>
      `
      : `
        <form id="new">
          <label>
            Nome do cliente
            <input name="name" required maxlength="120">
          </label>

          <button class="wide">
            Nova comanda
          </button>
        </form>

        ${state.orders.map(o => `
          <div class="card row">
            <div>
              ${esc(o.name)}<br>
              <small>${money(total(o))}</small>
            </div>

            <button data-open="${esc(o.id)}">
              Abrir
            </button>
          </div>
        `).join('')}
      `}
  `;

  updatePayment();
}

async function send(op,args){
  if(busy || !state?.sid) return;

  busy = true;
  render();

  try{
    const r = await addDoc(collection(db,'requests'),{
      uid:user.uid,
      adminUid:worker.adminUid,
      sid:state.sid,
      op,
      args,
      status:'pending',
      created:serverTimestamp()
    });

    const off = onSnapshot(r,s => {
      const v = s.data();

      if(v?.status === 'done' || v?.status === 'error'){
        off();
        busy = false;

        if(v.status === 'error'){
          alert(v.message);
        }

        if(op === 'pay' && v.status === 'done'){
          selected = null;
        }

        render();
      }
    },e => {
      busy = false;
      alert(e.message);
      render();
    });

  }catch(e){
    busy = false;
    alert(e.message);
    render();
  }
}

app.onclick = e => {
  
app.onclick = e => {
  const b = e.target.closest('button');
  if(!b) return;

  if(b.id === 'out' && !state?.sid){
    signOut(auth);
    return;
  }

  if(b.id === 'back'){
    selected = null;
    renameOpen = false;
    joinOpen = false;
    render();
    return;
  }

  if(b.dataset.open){
    selected = b.dataset.open;
    renameOpen = false;
    joinOpen = false;
    render();
    return;
  }

  if(b.id === 'toggleRename'){
    renameOpen = !renameOpen;
    joinOpen = false;
    render();
    return;
  }

  if(b.id === 'toggleJoin'){
    joinOpen = !joinOpen;
    renameOpen = false;
    render();
    return;
  }

  if(b.dataset.join){
    const source = state.orders.find(
      x => x.id === b.dataset.join
    );

    if(!source || source.id === selected) return;

    joinOpen = false;

    send('join',{
      id:selected,
      source:source.id
    });

    return;
  }

  if(b.dataset.plus){
    send('plus',{
      id:selected,
      pid:b.dataset.plus
    });
  }

  if(b.dataset.minus){
    send('minus',{
      id:selected,
      pid:b.dataset.minus
    });
  }
};


app.onsubmit = e => {
  e.preventDefault();

  const f = new FormData(e.target);

  if(e.target.id === 'new'){
    send('order',{
      name:f.get('name')
    });
  }

 if(e.target.id === 'rename'){
  renameOpen = false;

  send('rename',{
    id:selected,
    name:f.get('name')
  });
}

  if(e.target.id === 'join' && f.get('source')){
    if(confirm('Confirmar junção das comandas?')){
      send('join',{
        id:selected,
        source:f.get('source')
      });
    }
  }

  if(e.target.id === 'pay'){
    const p = payment();

    if(p?.ok){
      send('pay',{
        id:selected,
        amounts:p.amounts
      });
    }
  }
};

onAuthStateChanged(auth,u => {
  if(!u){
    location.replace('./index.html');
    return;
  }

  user = u;

  onSnapshot(doc(db,'workers',u.uid),s => {
    worker = s.data();

    stop?.();

    if(!worker?.active){
      app.textContent = 'Acesso não autorizado.';
      signOut(auth);
      return;
    }

    stop = onSnapshot(
      doc(db,'publicState',worker.adminUid),
      s => {
        state = s.data() || {
          sid:null,
          orders:[],
          products:[]
        };

        if(seenSid && seenSid !== state.sid){
          signOut(auth);
          return;
        }

        seenSid = state.sid;
        render();

      },
      e => app.textContent = e.message
    );

  },e => app.textContent = e.message);
});

function balance(o){
  return Math.max(0,total(o)-(o.paidTotal || 0));
}

function payment(){
  const form = document.getElementById('pay');
  const o = state?.orders.find(x => x.id === selected);

  if(!form || !o) return;

  const amounts = [0,1,2].map(i =>
    Math.round(Number(form.elements['p'+i].value)*100)
  );

  const received = amounts.reduce((a,b) => a+b,0);
  const remaining = balance(o)-received;

  const valid =
    form.checkValidity() &&
    amounts.every(n => Number.isSafeInteger(n) && n>=0) &&
    Number.isSafeInteger(received);

  return {
    amounts,
    received,
    remaining,
    valid,
    ok:
      valid &&
      o.items.length>0 &&
      remaining<=0 &&
      -remaining<=amounts[1]
  };
}

function updatePayment(){
  const p = payment();

  if(!p) return;

  document.getElementById('received').textContent =
    'Total recebido: '+money(p.received);

  const el = document.getElementById('remaining');

  if(!p.valid){
    el.textContent = 'Pagamento inválido';
    el.style.color = '#ef6666';

  }else if(p.remaining>0){
    el.textContent = 'Falta pagar: '+money(p.remaining);
    el.style.color = '#ef6666';

  }else if(p.remaining===0){
    el.textContent = 'Pagamento completo';
    el.style.color = '#4ade80';

  }else if(p.ok){
    el.textContent = 'Troco: '+money(-p.remaining);
    el.style.color = '#e6b84e';

  }else{
    el.textContent = 'Valor excedente: '+money(-p.remaining);
    el.style.color = '#ef6666';
  }

  document.querySelector('#pay button').disabled = !p.ok;
}

app.addEventListener('input',e => {
  if(e.target.closest('#pay')){
    updatePayment();
  }
});
