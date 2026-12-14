function groupLabel(o){const rows=o.sections||[];const ids=new Set([o.id,...rows.map(x=>x.id)]);const names=[o.name,...rows.map(x=>x.name)];return {name:[...new Map(names.filter(Boolean).map(n=>[n.trim().toLowerCase(),n])).values()].join(' + '),count:ids.size,dates:[...new Set([o.date,...rows.map(x=>x.date)].filter(Boolean))].sort()};}
function groupDate(o){return groupLabel(o).dates.map(d=>String(d).slice(0,10).split('-').reverse().join('/')).join(' e ');}

import {firebaseConfig} from './config.js';

import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';

import {
  getAuth,
  onAuthStateChanged,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

import {
  getFirestore,
  doc,
  onSnapshot,
  collection,
  addDoc,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const app = document.getElementById('app');
const project = initializeApp(firebaseConfig);
const auth = getAuth(project);
const db = getFirestore(project);

let worker;
let user;
let state;
let selected;
let seenSid;
let stop;
let stopWorker;

let busy = false;
let deferredTab = false;
let renameOpen = false;
let joinOpen = false;

let paymentDraft = ['','',''];
let people = 1;

const esc = s => String(s ?? '').replace(
  /[&<>"']/g,
  c => ({
    '&':'&amp;',
    '<':'&lt;',
    '>':'&gt;',
    '"':'&quot;',
    "'":'&#39;'
  }[c])
);

const money = n => (n / 100).toLocaleString(
  'pt-BR',
  {
    style:'currency',
    currency:'BRL'
  }
);

const total = o => o.items.reduce(
  (n,i) => n + i.price * i.qty,
  0
);

const balance = o => Math.max(
  0,
  total(o) - (o.paidTotal || 0)
);

function resetPanels(){
  renameOpen = false;
  joinOpen = false;
}

function resetPayment(){
  paymentDraft = ['','',''];
  people = 1;
}

function render(){

  if(!worker?.active || !state) return;

  const o = state.orders.find(
    x => x.id === selected
  );

  app.innerHTML = `
    <h2>${esc(worker.name)}</h2>

    <p style="color:${state.sid ? '#4ade80' : '#e6b84e'}">
      ${state.sid
        ? 'Vendas abertas'
        : 'Aguardando abertura das vendas'}
    </p>

    ${!state.sid
      ? '<button id="out" class="secondary">Sair</button>'

      : busy
      ? '<p>Processando operação...</p>'

      : o
      ? `

        <button id="back" class="secondary">
          ← Voltar
        </button>

        <div style="
          display:flex;
          align-items:center;
          justify-content:space-between;
          flex-wrap:wrap;
          gap:10px;
          margin:16px 0;
        ">

          <h2 style="margin:0">
            ${esc(o.name)}
          </h2>

          <button
            id="toggleRename"
            class="secondary"
            type="button"
          >
            ▤ Editar
          </button>

          <button
            id="toggleJoin"
            class="secondary"
            type="button"
          >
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

            <div style="
              display:flex;
              gap:8px;
              margin-top:10px;
            ">

              <button type="submit">
                Salvar
              </button>

              <button
                type="button"
                id="cancelRename"
                class="secondary"
              >
                Cancelar
              </button>

            </div>

          </form>

        ` : ''}

        ${joinOpen ? `

          <div class="card">

            <h3>Juntar comanda</h3>

            <p style="color:#bbb">
              Selecione a comanda que deseja juntar.
            </p>

            ${state.orders
              .filter(x => x.id !== o.id)
              .map(x => `

                <div style="
                  display:flex;
                  align-items:center;
                  justify-content:space-between;
                  gap:12px;
                  padding:12px 0;
                  border-bottom:1px solid #444;
                ">

                  <div>
                    <b>${esc(x.name)}</b>

                    <div style="
                      color:#bbb;
                      font-size:13px;
                    ">
                      ${money(balance(x))} · ${x.deferred ? "A pagar" : "Aberta"}
                    </div>
                  </div>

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

            <button
              type="button"
              id="cancelJoin"
              class="secondary"
              style="margin-top:12px"
            >
              Cancelar
            </button>

          </div>

        ` : ''}

        ${(o.sections||[]).map(x=>`<details class="card" open><summary>${esc(x.name)} · ${esc(x.date.split('-').reverse().join('/'))} · ${money(x.items.reduce((n,i)=>n+i.price*i.qty,0))}</summary>${x.items.map(i=>`<p>${esc(i.name)} × ${i.qty} — ${money(i.price*i.qty)}</p>`).join('')}</details>`).join('')}
        ${o.canUnjoin?'<button id="unjoin" class="secondary">Desfazer junção</button>':''}
        <h3>${esc(o.name)}</h3>

        ${state.products.map(p => {

          const qty = o.items
            .filter(i => i.pid === p.id)
            .reduce((n,i) => n + i.qty,0);

          return `

            <div class="card" style="
              display:flex;
              align-items:center;
              justify-content:space-between;
              flex-wrap:nowrap;
              gap:12px;
              padding:14px;
              margin-bottom:10px;
            ">

              <div style="flex:1;min-width:0">

                <div>
                  ${esc(p.name)}
                </div>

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
                  ${!o.items.some(i => i.pid === p.id && i.removable) ? 'disabled' : ''}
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
                >
                  −
                </button>

                <span style="
                  min-width:14px;
                  text-align:center;
                  color:#fff;
                ">
                  ${qty}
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
                >
                  +
                </button>

              </div>

            </div>

          `;

        }).join('')}

        <p class="total" style="
          font-size:24px;
          color:#e6b84e;
        ">
          Total: ${money(total(o))}<br>Já pago: ${money(o.paidTotal || 0)}<br>Saldo: ${money(balance(o))}
        </p>

        <h2>Pagamento</h2>

        <form id="pay" class="card">
          <label>Dividir igualmente entre pessoas<input name="people" type="number" min="1" step="1" value="${people}"></label>
          <p id="split"></p>

          ${['Pix','Dinheiro','Cartão'].map(
            (m,i) => `

              <label>
                ${m} (R$)

                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputmode="decimal"
                  name="p${i}"
                  value="${esc(paymentDraft[i])}"
                >
              </label>

            `
          ).join('')}

          <p id="received" style="
            font-size:18px;
            font-weight:bold;
          "></p>

          <p id="remaining" aria-live="polite" style="
            font-size:20px;
            font-weight:bold;
          "></p>

          <button
            type="submit"
            class="wide"
            disabled
          >
            Fechar comanda
          </button>
          <button type="submit" id="defer" class="wide secondary" disabled>Deixar para pagar depois</button>

        </form>

      `

      : `

        <button id="tabOpen" type="button">Comandas abertas</button>
        <button id="tabDeferred" type="button" class="secondary">Comandas a pagar</button>
        <h2>${deferredTab ? 'Comandas a pagar' : 'Comandas abertas'}</h2>
        ${deferredTab ? '' : `

        <form id="new">

          <label>
            Nome do cliente

            <input
              name="name"
              required
              maxlength="120"
              placeholder="Nome do cliente"
            >
          </label>

          <button class="wide">
            Nova comanda
          </button>

        </form>

        `}
        ${state.orders.filter(o => !!o.deferred === deferredTab).map(o => `

          <div class="card row" style="
            display:flex;
            align-items:center;
            justify-content:space-between;
            gap:12px;
          ">

            <div>

              <b>${esc(groupLabel(o).name)}</b>
              ${groupLabel(o).count>1?`<div style="color:#bbb">${groupLabel(o).count} comandas agrupadas</div>`:''}

              <div style="color:#bbb">
                ${deferredTab && groupLabel(o).count===1 ? "Venda original: " : ""}${esc(groupDate(o))} · ${money(balance(o))}
              </div>

            </div>

            <button data-open="${esc(o.id)}">
              Abrir
            </button>

          </div>

        `).join('')}

      `
    }

  `;

  updatePayment();
}

function payment(){

  const form = document.getElementById('pay');

  const o = state?.orders.find(
    x => x.id === selected
  );

  if(!form || !o) return;

  const amounts = [0,1,2].map(i =>
    Math.round(
      Number(form.elements['p'+i].value) * 100
    )
  );

  const received = amounts.reduce(
    (a,b) => a+b,
    0
  );

  const remaining = balance(o) - received;

  const valid =
    form.checkValidity() &&
    amounts.every(n =>
      Number.isSafeInteger(n) && n >= 0
    ) &&
    Number.isSafeInteger(received);

  const ok =
    valid &&
    o.items.length > 0 &&
    remaining <= 0 &&
    -remaining <= amounts[1];

  return {
    amounts,
    received,
    remaining,
    valid,
    ok
  };
}

function updatePayment(){

  const p = payment();

  if(!p) return;

  const o = state.orders.find(x=>x.id===selected);
  const n = Math.max(1,Math.floor(people)||1);
  const base = Math.floor(balance(o)/n), extra = balance(o)%n;
  document.getElementById('split').textContent = extra ? `${extra} pessoa(s): ${money(base+1)} | ${n-extra} pessoa(s): ${money(base)}` : `${money(base)} por pessoa`;
  const received = document.getElementById('received');
  const remaining = document.getElementById('remaining');
  const button = document.querySelector('#pay button');

  received.textContent =
    'Total recebido: ' + money(p.received);

  if(!p.valid){

    remaining.textContent =
      'Pagamento inválido';

    remaining.style.color = '#ef6666';

  }else if(p.remaining > 0){

    remaining.textContent =
      'Falta pagar: ' + money(p.remaining);

    remaining.style.color = '#e6b84e';

  }else if(p.remaining === 0){

    remaining.textContent =
      'Pagamento completo';

    remaining.style.color = '#4ade80';

  }else if(p.ok){

    remaining.textContent =
      'Troco: ' + money(-p.remaining);

    remaining.style.color = '#4ade80';

  }else{

    remaining.textContent =
      'Valor excedente: ' + money(-p.remaining);

    remaining.style.color = '#ef6666';

  }

  button.disabled = !p.ok || busy;
  document.getElementById("defer").disabled = busy || !p.valid || p.remaining <= 0 || !state.orders.find(x=>x.id===selected)?.items.length;
}

app.addEventListener('input',e => {

  if(e.target.closest('#pay')){

    const form = document.getElementById('pay');

    people = Number(form.elements.people.value);
    paymentDraft = [0,1,2].map(
      i => form.elements['p'+i].value
    );

    updatePayment();

  }

});

async function send(op,args){

  if(
    busy ||
    !state?.sid ||
    !worker?.active ||
    !user
  ) return;

  busy = true;
  render();

  try{

    const r = await addDoc(
      collection(db,'requests'),
      {
        uid:user.uid,
        adminUid:worker.adminUid,
        sid:state.sid,
        op,
        args,
        status:'pending',
        created:serverTimestamp()
      }
    );

    const response = await fetch('https://zeus-espeteria-testes.davy-dado.workers.dev/process', {
      method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer '+await user.getIdToken()}, body:JSON.stringify({rid:r.id})
    });
    if(!response.ok) throw Error('Falha no servidor. Confira a comanda antes de repetir.');
    const off = onSnapshot(r,s => {

      const v = s.data();

      if(
        v?.status === 'done' ||
        v?.status === 'error'
      ){

        off();
        busy = false;

        if(v.status === 'error'){

          alert(
            v.message ||
            'Não foi possível realizar a operação.'
          );

        }else{

          if(op === 'pay'){

            if(args.defer) deferredTab = true;
            selected = null;
            resetPayment();
            resetPanels();

          }

          if(op === 'rename' || op === 'join'){
            resetPanels();
          }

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

  const b = e.target.closest('button');

  if(!b || b.disabled) return;

  if(b.id === 'out' && !state?.sid){

    signOut(auth);
    return;

  }

  if(b.id === 'tabOpen' || b.id === 'tabDeferred'){ deferredTab = b.id === 'tabDeferred'; render(); return; }

  if(b.id==='unjoin'){if(confirm('Desfazer junção?'))send('unjoin',{id:selected});return;}
  if(b.id === 'back'){

    selected = null;

    resetPanels();
    resetPayment();
    render();

    return;

  }

  if(b.dataset.open){

    selected = b.dataset.open;

    resetPanels();
    resetPayment();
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

  if(b.id === 'cancelRename'){

    renameOpen = false;

    render();
    return;

  }

  if(b.id === 'cancelJoin'){

    joinOpen = false;

    render();
    return;

  }

  if(b.dataset.join){

    const source = state.orders.find(
      x => x.id === b.dataset.join
    );

    const target = state.orders.find(
      x => x.id === selected
    );

    if(
      !source ||
      !target ||
      source.id === target.id
    ) return;

    if(confirm(
      'Juntar a comanda de ' +
      source.name +
      ' com a de ' +
      target.name +
      '?'
    )){

      send('join',{
        id:selected,
        source:source.id
      });

    }

    return;

  }

  if(b.dataset.plus){

    send('plus',{
      id:selected,
      pid:b.dataset.plus
    });

    return;

  }

  if(b.dataset.minus){

    send('minus',{
      id:selected,
      pid:b.dataset.minus
    });

    return;

  }

};

app.onsubmit = e => {

  e.preventDefault();

  if(busy) return;

  const f = new FormData(e.target);

  if(e.target.id === 'new'){

    const name = String(
      f.get('name') || ''
    ).trim();

    if(!name) return;

    send('order',{
      name
    });

    return;

  }

  if(e.target.id === 'rename'){

    const name = String(
      f.get('name') || ''
    ).trim();

    if(!name) return;

    send('rename',{
      id:selected,
      name
    });

    return;

  }

  if(e.target.id === 'pay'){

    const p = payment();

    const defer = e.submitter?.id === 'defer';
    if(!p || (defer ? !p.valid || p.remaining <= 0 : !p.ok)){

      alert(
        'Confira os valores do pagamento.'
      );

      return;

    }

    send('pay',{
      id:selected,
      amounts:p.amounts,
      defer
    });

  }

};

onAuthStateChanged(auth,u => {

  stop?.();
  stopWorker?.();

  if(!u){

    location.replace('./index.html');
    return;

  }

  user = u;

  stopWorker = onSnapshot(
    doc(db,'workers',u.uid),

    s => {

      worker = s.data();

      stop?.();

      if(!worker?.active){

        app.textContent =
          'Acesso não autorizado.';

        signOut(auth);
        return;

      }

      stop = onSnapshot(
        doc(
          db,
          'publicState',
          worker.adminUid
        ),

        s => {

          state = s.data() || {
            sid:null,
            orders:[],
            products:[]
          };

          if(!state.sid || (seenSid && seenSid !== state.sid)){

            signOut(auth);
            return;

          }

          seenSid = state.sid;

          render();

        },

        e => {

          app.textContent =
            'Erro ao carregar comandas: ' +
            e.message;

        }

      );

    },

    e => {

      app.textContent =
        'Erro ao verificar funcionário: ' +
        e.message;

    }

  );

});
