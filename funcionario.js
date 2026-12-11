
import {firebaseConfig} from './config.js';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {getAuth,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {getFirestore,doc,onSnapshot,collection,addDoc,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const app = document.getElementById('app');
const project = initializeApp(firebaseConfig);
const auth = getAuth(project);
const db = getFirestore(project);

let worker, user, state, selected, seenSid, stop;
let busy = false;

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
        <button id="back" class="secondary">Voltar</button>

        <h2>${esc(o.name)}</h2>

        <form id="rename">
          <input name="name" required value="${esc(o.name)}">
          <button>Renomear</button>
        </form>

        ${state.products.map(p => `
          <div class="card" style="
            display:flex;
            align-items:center;
            justify-content:space-between;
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
          Total: ${money(total(o))}
        </p>

        ${state.orders.some(x => x.id !== o.id)
          ? `
            <form id="join">
              <label>Selecione a comanda para juntar</label>

              <select name="source" required>
                <option value="">Selecione uma comanda</option>

                ${state.orders
                  .filter(x => x.id !== o.id)
                  .map(x => `
                    <option value="${esc(x.id)}">
                      ${esc(x.name)} — ${money(total(x))}
                    </option>
                  `).join('')}
              </select>

              <button class="wide">
                Juntar comanda
              </button>
            </form>
          `
          : ''}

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
                required
              >
            </label>
          `).join('')}

          <button class="wide">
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
  const b = e.target.closest('button');
  if(!b) return;

  if(b.id === 'out' && !state?.sid){
    signOut(auth);
  }

  if(b.id === 'back'){
    selected = null;
    render();
  }

  if(b.dataset.open){
    selected = b.dataset.open;
    render();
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
    send('rename',{
      id:selected,
      name:f.get('name')
    });
  }

  if(e.target.id === 'join' && f.get('source')){
    const source = state.orders.find(
      o => o.id === f.get('source')
    );

    const target = state.orders.find(
      o => o.id === selected
    );

    if(!source || !target || source.id === target.id){
      return;
    }

    if(confirm(
      `Juntar a comanda de ${source.name} com a de ${target.name}?`
    )){
      send('join',{
        id:selected,
        source:source.id
      });
    }
  }

  if(e.target.id === 'pay'){
    const amounts = [0,1,2].map(
      i => Math.round(Number(f.get('p'+i))*100)
    );

    const order = state.orders.find(
      o => o.id === selected
    );

    if(!order) return;

    if(amounts.some(n => !Number.isSafeInteger(n) || n < 0)){
      alert('Informe valores de pagamento válidos.');
      return;
    }

    if(amounts.reduce((a,b) => a+b,0) !== total(order)){
      alert('O valor do pagamento deve ser igual ao total da comanda.');
      return;
    }

    send('pay',{
      id:selected,
      amounts
    });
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
