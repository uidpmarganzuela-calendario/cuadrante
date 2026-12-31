'use strict';
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,GoogleAuthProvider,signInWithPopup,signInWithRedirect,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,doc,setDoc,getDoc,deleteDoc,collection,onSnapshot,addDoc,serverTimestamp,query,where,getDocs,writeBatch} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

// ---------- Firebase ----------
const firebaseConfig={apiKey:'AIzaSyDknsFnRKZCkZEgBHS6e_7y9xewa2--8k4',authDomain:'calendario-cuadraturnos.firebaseapp.com',projectId:'calendario-cuadraturnos',storageBucket:'calendario-cuadraturnos.firebasestorage.app',messagingSenderId:'262012629218',appId:'1:262012629218:web:c70cc949197592f113aebb'};
const fbApp=initializeApp(firebaseConfig);
const auth=getAuth(fbApp);
// Caché local: la app funciona sin cobertura y sube los cambios al recuperarla.
const db=initializeFirestore(fbApp,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});

// ---------- Cuadrante base ----------
const LOCAL_KEY='noche12-pwa-v1';const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
// ---------- Cuadrantes ----------
const CUADRANTES={'noche-1-1':{tipo:'Noche',nombre:'Noche 1-1'},'noche-1-2':{tipo:'Noche',nombre:'Noche 1-2',pref:true},'fsl':{tipo:'Fin de semana libre',nombre:'Fin de semana libre'}};
for(const t of [['manana','Mañana'],['tarde','Tarde']])for(let i=1;i<=6;i++)CUADRANTES[`${t[0]}-${i}`]={tipo:t[1],nombre:`${t[1]} ${i}`,dia:i};
const TIPOS=[['Noche','Turno de noche 1 · 2 cuadrantes'],['Mañana','Turno de mañana · 6 cuadrantes'],['Tarde','Turno de tarde · 6 cuadrantes'],['Fin de semana libre','Lunes a viernes · 1 cuadrante']];
// Noche 1-2: ciclo de 14 días desde el 1/1/2027. Noche 1-1 es su inverso.
const N12=['rest','rest','rest','service','rest','rest','rest','service','service','service','rest','service','service','service'];
// Mañana y tarde: ciclo de 6 semanas desde el lunes 7/12/2026. A = L-V servicio; B = libra X-J y trabaja S-D; C = libra L-M y trabaja S-D.
const WEEK={A:'SSSSSLL',B:'SSLLSSS',C:'LLSSSSS'};const CYCLE='ABAACA';const OFFSET={1:0,2:3,3:2,4:5,5:1,6:4};
// ---------- Festivos 2027 (instrucción oficial) ----------
// Noche: cuenta la víspera (TF si es servicio, LF si es descanso). Día: el propio festivo (TF si está asignado, F si se libra, LF si cae en descanso).
const FEST_2027=['2027-01-01','2027-01-06','2027-03-19','2027-03-25','2027-03-26','2027-03-27','2027-05-01','2027-05-15','2027-08-16','2027-10-12','2027-11-01','2027-11-09','2027-12-06','2027-12-08','2027-12-24','2027-12-25','2027-12-31'];
let festDia=new Set(FEST_2027);
let festSet=new Set([...FEST_2027,'2028-01-01']); // ★ y vísperas de noche
const ASIG={'noche-1-1':['2027-01-06','2027-03-19','2027-03-27','2027-08-16','2027-12-06','2027-12-08','2027-12-24','2028-01-01'],'noche-1-2':['2027-03-25','2027-03-26','2027-05-01','2027-05-15','2027-10-12','2027-11-01','2027-11-09','2027-12-25','2027-12-31'],
 1:['2027-01-06','2027-05-15','2027-10-12','2027-11-01','2027-11-09','2027-12-31'],2:['2027-01-06','2027-05-15','2027-10-12','2027-11-01','2027-12-06','2027-12-31'],3:['2027-03-19','2027-05-01','2027-08-16','2027-11-09','2027-12-06','2027-12-08'],4:['2027-03-19','2027-05-01','2027-08-16','2027-11-09','2027-10-12','2027-12-08'],5:['2027-01-01','2027-03-25','2027-03-26','2027-03-27','2027-12-24','2027-12-25'],6:['2027-01-01','2027-03-25','2027-03-26','2027-03-27','2027-12-24','2027-12-25'],fsl:[]};
let ASIG_SET=Object.fromEntries(Object.entries(ASIG).map(([k,v])=>[k,new Set(v)]));
// Cambios de descanso semanal de la instrucción (factor corrector).
let OVR={2:{'2027-01-04':'rest','2027-01-05':'rest','2027-01-06':'service','2027-01-07':'service'},6:{'2027-03-22':'rest','2027-03-23':'rest','2027-03-24':'service','2027-03-25':'service'}};
// Códigos de libranza (valor guardado: 'c'+número).
const CODES=[[1,'HORAS LIBRES AÑOS ANTERIORES'],[2,'HORAS LIBRES'],[3,'AUSENCIA MEDICA SIN BAJA'],[4,'COMPENSACION FESTIVOS'],[5,'FESTIVOS'],[7,'ASUNTOS PARTICULARES'],[8,'ASUNTOS PARTICULARES AÑO ANTERIOR'],[9,'DIAS ADICIONALES ASUNTOS PARTICULARES'],[10,'LIC. LACTANCIA ACUMULADA'],[12,'DESCANSO SEMANAL'],[13,'DIA ADICIONAL ASUNTOS PARTICULARES ANTIGÜEDAD AÑO ANTERIOR'],[14,'COMP. FESTIVOS AÑO ANTERIOR'],[15,'DIA ADICIONAL ANTIGÜEDAD AÑO ANTERIOR'],[16,'PRODUCTIVIDAD POR OBJETIVOS'],[19,'ENF/HOSP/REPO FAMILIAR'],[21,'DESCANSO SEMANAL ADELANTADO/RETRASADO'],[22,'DESCANSO SEMANAL CON DPO'],[23,'MATRIMONIO'],[24,'ASISTENCIA MATRIMONIO FAMILIAR'],[25,'FALLECIMIENTO FAMILIAR'],[26,'PERMISO PATERNIDAD'],[31,'EXÁMENES OFICIALES'],[32,'DIAS ART. 15.4H (Tras. Domicilio, Tram. Matrimonio)'],[34,'CURSOS Artículo 70'],[39,'LIBRE POR RESOLUCION ADMINISTRATIVA'],[40,'MATERNIDAD'],[41,'PERMISO SIN SUELDO'],[42,'SUSPENSION DE FUNCIONES'],[43,'DEBERES PÚBL./PERS./CONCILIACIÓN (NO DPO)'],[45,'DIAS ADICIONALES POR ANTIGÜEDAD'],[46,'DIA DISFRUTE SENTENCIA JUDICIAL'],[47,'DIA DE VACACIONES POR SENTENCIA'],[49,'REUNION AF. MAYOR REPRE. 1º SEMESTRE'],[50,'REUNION AF. MAYOR REPRE. 2º SEMESTRE'],[51,'REUNION AF. ESPECIAL REPR. (4 H/Trimestre)'],[52,'REUNION AF. PRESENCIA CUALIF. (1 H/Trimestre)'],[53,'ASAMBLEA GENERAL'],[54,'ASAMBLEA LOCAL'],[56,'VACACIONES'],[61,'FLEXIBILIDAD HORARIA'],[81,'HORAS ART. 15 4º L (POLICIAL)'],[82,'HORAS ART. 15 4º L (POLICIAL) AÑO ANTERIOR'],[85,'COMP. FESTIVOS 24 Y 31 DICIEMBRE'],[89,'COMPENSACIÓN EXCESO/AJUSTE DE JORNADA'],[90,'NDPO - COMPENSACIÓN JORNADA SAN ISIDRO Y VERANO'],[94,'COMPENSACIÓN JORNADA SAN ISIDRO Y VERANO (AÑO ANT)'],[103,'AUSENCIAS PARCIALES'],[104,'HORAS LIBRES NO VALIDAS PARA DPO'],[106,'CREDITO SINDICAL'],[107,'HORAS LIBRES SI DPO-CADUCIDAD ANUAL'],[109,'PERMISO PARENTAL ART. 128.2 RD 5/23'],[110,'Compensación TAF fuera de jornada']];
// Tipos añadidos a partir de los servicios del cuerpo (código de servicio de 4 dígitos).
const EXTRA=[['s1043','EXAMEN PARA ASCENSO','EXA'],['s545','DEBERES PÚBL./PERS./CONCILIACIÓN (SI DPO)','DPS'],['s519','BAJA POR ENFERMEDAD COMÚN','BJ'],['s518','ACCIDENTE LABORAL','ACL'],['s593','DÍA PERMISO 25 AÑOS DE SERVICIO','D25'],['s655','PERMISO ADOPCIÓN','ADO'],['s1327','DÍA POR ACUMULACIÓN DE AUSENCIAS PARCIALES','DAU']];
const CODE_NAME=Object.assign(Object.fromEntries(CODES.map(([n,t])=>['c'+n,t])),Object.fromEntries(EXTRA.map(([v,t])=>[v,t])));
const SIGLA={service:'S',rest:'L',holiday:'TF',lf:'LF',fl:'F',extra:'SE',c1:'HLA',c2:'HL',c3:'AM',c4:'CF',c5:'FES',c7:'AP',c9:'DAP',c10:'LAC',c12:'DS',c14:'CFA',c16:'PO',c19:'ENF',c21:'DSA',c22:'DSD',c23:'MTR',c24:'AMF',c25:'FF',c26:'PAT',c31:'EX',c32:'TD',c34:'CUR',c40:'MAT',c41:'PSS',c42:'SF',c43:'DP',c45:'Va',c49:'R1S',c50:'R2S',c51:'RE',c52:'RPC',c53:'AG',c54:'AL',c56:'V',c61:'FH',c81:'HP',c82:'HPA',c85:'C24',c89:'CEJ',c90:'CSV',c94:'CSA',c103:'AUP',c104:'HND',c106:'CS',c107:'HLD',c109:'PP',c110:'TAF',c8:'APA',c13:'DAA',c15:'VaA',c39:'LRA',c46:'SJ',c47:'VS',s1043:'EXA',s545:'DPS',s519:'BJ',s518:'ACL',s593:'D25',s655:'ADO',s1327:'DAU'};
const VACATION=new Set(['c56','c45']);
const PREF_COLOR={red:'#d83a38',green:'#1b9c50',yellow:'#f5d529',none:'#dce4ec'};
const LEGACY={vacation:'c56'}; // valores de versiones anteriores
const $=id=>document.getElementById(id);
const state={name:'',days:{},asig:[],colorPref:'',colores:{},tipos:[],prod:{cat:'policia',obj:'91-100',venta:0,pie:0},cfg:{},admin:false,listado:null};let uid=null,userEmail='',unsubDays=null,unsubUser=null;let month=0,year=2027,selected=null;
// Se abre en el mes actual; antes de 2027 (inicio del cuadrante) abre enero de 2027.
{const t=new Date();if(t.getFullYear()>=2027){year=t.getFullYear();month=t.getMonth()}}
function key(y,m,d){return `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`}
function diffDays(y,m,d,yy,mm,dd){return Math.round((Date.UTC(y,m,d)-Date.UTC(yy,mm,dd))/86400000)}
function nextKey(y,m,d){const t=new Date(Date.UTC(y,m,d+1));return key(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate())}
// Cuadrante vigente en una fecha: la última asignación con fecha de inicio anterior o igual (antes de la primera, la primera).
function cuadranteOn(k){const a=state.asig;if(!a.length)return null;let c=a[0].c;for(const x of a)if(x.desde<=k)c=x.c;return c}
function patternOf(c,y,m,d){const k=key(y,m,d);const def=CUADRANTES[c];
  if(c==='noche-1-2'||c==='noche-1-1'){const p=N12[((diffDays(y,m,d,2027,0,1)%14)+14)%14];return c==='noche-1-2'?p:(p==='service'?'rest':'service')}
  const dow=(new Date(Date.UTC(y,m,d)).getUTCDay()+6)%7;
  if(c==='fsl')return dow<5?'service':'rest';
  const o=OVR[def.dia];if(o&&o[k])return o[k];
  const w=((Math.floor(diffDays(y,m,d,2026,11,7)/7)%6)+6)%6;return WEEK[CYCLE[(w+OFFSET[def.dia])%6]][dow]==='S'?'service':'rest'}
function baseFor(c,y,m,d){if(!c||!CUADRANTES[c])return'rest';const p=patternOf(c,y,m,d),k=key(y,m,d);
  if(c.startsWith('noche')){const nk=nextKey(y,m,d);if(festSet.has(nk))return p==='service'?(ASIG_SET[c].has(nk)?'holiday':'service'):'lf';return p}
  if(festDia.has(k)){const own=ASIG_SET[c==='fsl'?'fsl':CUADRANTES[c].dia];if(own.has(k))return'holiday';return p==='service'?'fl':'lf'}
  return p}
function base(y,m,d){return baseFor(cuadranteOn(key(y,m,d)),y,m,d)}
// Franja de preferencias (solo Noche 1-2). Rotación proyectada: 25 dic 2026 a 7 ene 2027 amarillo; 8-21 ene rojo; 22 ene-4 feb verde.
function rotFor(c){const r=state.cfg.rotacion&&state.cfg.rotacion[c];if(r&&r.activa===false)return null;if(r&&/^\d{4}-\d{2}-\d{2}$/.test(r.inicio)&&Array.isArray(r.orden)&&r.orden.length)return r;return c==='noche-1-2'?{inicio:'2026-12-25',orden:['yellow','red','green'],periodo:14}:null}
function basePref(y,m,d){const c=cuadranteOn(key(y,m,d));const r=c&&rotFor(c);if(!r)return'none';const type=base(y,m,d);if(type!=='service'&&type!=='holiday')return'none';const [iy,im,id]=parseK(r.inicio);const per=Math.max(1,parseInt(r.periodo)||14),n=r.orden.length;const ix=((Math.floor(diffDays(y,m,d,iy,im,id)/per)%n)+n)%n;return r.orden[ix]}
function tipo(s){return state.tipos.find(t=>t.id===s)}
function normStatus(s){s=LEGACY[s]||s;return s==='service'||s==='rest'||s==='holiday'||s==='lf'||s==='fl'||s==='extra'||CODE_NAME[s]||tipo(s)?s:'auto'}
// Paleta: colores por defecto y personalizados por el usuario.
const DEF_COLOR={service:'#35a4d8',rest:'#a3eb35',holiday:'#1d4ed8',lf:'#16a34a',fl:'#f39c12',extra:'#d83a38',c56:'#14532d',c45:'#14532d'};
function customColor(s){return state.colores[s]||(tipo(s)&&tipo(s).color)||null}
function defColor(s){return DEF_COLOR[s]||'#d83a38'}
function textOn(hex){const n=parseInt(hex.slice(1),16),r=n>>16&255,g=n>>8&255,b=n&255;return(0.299*r+0.587*g+0.114*b)/255>0.6?'#14263b':'#ffffff'}
function paint(el,s){const c=customColor(s);if(c){el.style.background=c;el.style.color=textOn(c)}}
// Tipos válidos para DPO (según Servicios del Cuerpo, códigos de 4 dígitos). El resto no cuenta.
const DPO_SI=new Set(['service','holiday','c13','c15','c46','c1','c2','c9','c10','c19','c22','c23','c25','c26','c40','c45','c85','c106','c107','c110','s1043','s545','s518','s593','s655','s1327']);
function isDpo(st){return DPO_SI.has(st)||!!(tipo(st)&&tipo(st).cuenta)}
// Ausencias por horas. dpo:false = restan (escala anual); dpo:true = la jornada cuenta completa.
const HOUR_TYPES=[['705','Ausencia parcial causa fuerza mayor',false],['1320','Médico atención primaria (NO DPO)',false],['3005','Horas libres no válidas DPO',false],['3007','Horas libres no válidas DPO (año ant.)',false],['1319','Conciliación familiar NO DPO',false],['1326','Deberes públ./pers./conciliación NO DPO',false],['667','Horas art. 15.4º L (Policial)',false],['669','Horas art. 15.4º L (Policial) año ant.',false],['3013','Ejercer derecho al voto',false],['1313','Horas permiso retribuido curso prof.',false],['1314','Horas disfrute sentencia judicial',false],['1318','Horas acumuladas años anteriores',false],['1216','Tutoría hijos',false],['617','Reducción de jornada parcial',false],
 ['1303','Médico especialista (SI DPO)',true],['1305','Deberes públ./pers./conciliación SI DPO',true],['1307','Horas sindicales',true],['1309','SI-DPO horas acumuladas',true],['1551','Horas libres SI DPO (caducidad anual)',true],['1547','Horas factor corrector',true],['2029','Cuidado hijo menor enf. grave (horas)',true],['2055','Permiso lactancia (horas)',true],['1106','Examen ascenso (horas)',true],['1301','Curso horas CIFSE / Escuela (máx. 5 días)',true]];
// Invalidantes: anulan el día entero para DPO y no suman horas (reuniones/asambleas de afiliados).
HOUR_TYPES.push(['1403','Reunión afiliados sindicatos especial repr. (4 h/trim.)','inv'],['1048','R. af. sindicatos mayor repr. (horas 1º semestre)','inv'],['1050','R. af. sindicatos mayor repr. (horas 2º semestre)','inv']);
const HOUR_MAP=Object.fromEntries(HOUR_TYPES.map(([c,n,d])=>[c,{n,d:d===true,inv:d==='inv'}]));
function invalida(k){const e=state.days[k];return!!(e&&HOUR_MAP[e.horasTipo]&&HOUR_MAP[e.horasTipo].inv)}
// Escala de días descontados por horas NO DPO acumuladas en el año.
const ESCALA={dia:[8,13,21,29],noche:[10,16,26,36]};const PASO={dia:8,noche:10};
function diasPorHoras(t,h){const e=ESCALA[t];let n=0;for(const x of e)if(h>=x)n++;if(n===e.length){let x=e[e.length-1]+PASO[t];while(h>=x){n++;x+=PASO[t]}}return n}
function turnoDe(c){return c&&c.startsWith('noche')?'noche':'dia'}
const COEF=0.59;
function dpoYear(y){const lim=todayKey(),out={dias:{dia:0,noche:0},horas:{dia:0,noche:0},inv:{dia:0,noche:0}};let last=null;
  for(let m=0;m<12;m++){const n=new Date(Date.UTC(y,m+1,0)).getUTCDate();for(let d=1;d<=n;d++){const k=key(y,m,d);if(k>lim)break;const t=turnoDe(cuadranteOn(k));last=t;const v=effective(y,m,d),e=state.days[k]||{};if(isDpo(v.status)){if(invalida(k))out.inv[t]++;else out.dias[t]++}if(e.horas>0&&HOUR_MAP[e.horasTipo]&&!HOUR_MAP[e.horasTipo].d&&!HOUR_MAP[e.horasTipo].inv)out.horas[t]+=e.horas}}
  const cur=last||turnoDe(cuadranteOn(lim));out.cur=cur;out.desc={dia:diasPorHoras('dia',out.horas.dia),noche:diasPorHoras('noche',out.horas.noche)};
  const net={dia:out.dias.dia-out.desc.dia,noche:out.dias.noche-out.desc.noche};const other=cur==='noche'?'dia':'noche';
  out.mixto=(out.dias[other]+out.horas[other])>0;out.neta=net[cur]+(cur==='noche'?net.dia*COEF:net.noche/COEF);out.bruto=out.dias.dia+out.dias.noche;out.invTotal=out.inv.dia+out.inv.noche;out.validos=out.bruto+out.invTotal;out.horasNo=out.horas.dia+out.horas.noche;out.descTotal=out.desc.dia+out.desc.noche;return out}
// ---------- Productividad (Acuerdo 2026-2029, importes 2026) ----------
const TRAMOS=['1.1','1.2','1.3','2.1','2.2','3.1','4.1','4.2','4.3','4.4'];
const MIN_JOR={dia:[170,174,178,181,185,190,191,195,199,203],noche:[91,96,100,104,107,111,112,117,122,127]};
const PCT={'91-100':[63,68,74,78,90,100,112,120,130,140],'81-90':[62,65,70,73,85,95,105,115,125,135],'70-80':[60,62,68,70,80,90,100,110,120,125]};
const CATS={jefe_sup:['Jefe/a Superior del Cuerpo',56.01,9245.20],jefe_cg:['Jefe/a de Comisaría General',56.01,7264.10],jefe_cz:['Jefe/a de Comisaría Zonal',56.01,6603.71],jefe_cp:['Jefe/a de Comisaría Principal',56.01,6603.71],comisario:['Comisario/a',56.01,5943.35],inspector:['Inspector/a',50.39,5282.97],subinspector:['Subinspector/a',44.80,4622.60],oficial:['Oficial',39.19,4160.32],policia:['Policía',33.61,3500.00],auxiliar:['P.O. Auxiliar de Policía',28.00,2773.57]};
const PIE={dia:[38,76,114,152],noche:[22,44,66,88]};
const eur=x=>{const [e,c]=(Math.round(x*100)/100).toFixed(2).split('.');return e.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+c+' €'};
function finesTrabajados(y){const lim=todayKey();let n=0;for(let m=0;m<12;m++){const nd=new Date(Date.UTC(y,m+1,0)).getUTCDate();for(let d=1;d<=nd;d++){const k=key(y,m,d);if(k>lim)return n;const st=effective(y,m,d).status;if(st!=='service'&&st!=='holiday')continue;const dow=(new Date(Date.UTC(y,m,d)).getUTCDay()+6)%7;const t=turnoDe(cuadranteOn(k));if(t==='noche'?(dow===4||dow===5):(dow===5||dow===6))n++}}return n}
function bloqueaVenta(y){const pre=String(y)+'-';const bad=new Set(['c49','c50','c51','c52','c53','c54','c34']);for(const [k,e] of Object.entries(state.days))if(k.startsWith(pre)&&(bad.has(e.status)||e.horasTipo==='1313'||e.horasTipo==='1403'))return k;return null}
// Importes del año: configuración del administrador (año exacto o el más reciente anterior) o los de 2026.
function impFor(y){const I=state.cfg.importes||{};const ys=Object.keys(I).map(Number).filter(x=>x<=y).sort((a,b)=>b-a);const c=ys.length?I[ys[0]]:null;
  return{y:ys.length?ys[0]:2026,cats:c&&c.cats?Object.fromEntries(Object.entries(CATS).map(([k,v])=>[k,[v[0],Number(c.cats[k]&&c.cats[k][0])||v[1],Number(c.cats[k]&&c.cats[k][1])||v[2]]])):CATS,pct:c&&c.pct?c.pct:PCT,min:c&&c.min?c.min:MIN_JOR}}
function calcProd(y){const IM=impFor(y);const r=dpoYear(y),t=r.cur,P=state.prod,cat=IM.cats[P.cat]||IM.cats.policia,pct=IM.pct[P.obj]||IM.pct['91-100'],mins=IM.min[t];
  const A=Math.round(r.neta*10)/10;const out={turno:t,A,cat,minimo:mins[0],impY:IM.y,pctTab:pct};
  const bloq=bloqueaVenta(y);out.ventaBloq=bloq;let J=A;if(P.venta>0&&A>=mins[0]&&!bloq){J=A+P.venta;out.ventaAplicada=P.venta}
  out.J=J;let i=-1;for(let k=0;k<mins.length;k++)if(J>=mins[k])i=k;
  if(i<0){const B=pct[0]/100*cat[2];out.proporcional=true;out.total=Math.round(A*B/mins[0]*100)/100;out.faltan=Math.ceil(mins[0]-J);return out}
  out.tramo=TRAMOS[i];out.pct=pct[i];let imp=pct[i]/100*cat[2];out.impTramo=imp;
  let inc=0;for(let k=0;k<PIE[t].length;k++)if((P.pie||0)>=PIE[t][k])inc=(k+1)*5;out.inc=inc;const pres=imp*(1+inc/100);out.pres=pres;
  const fines=finesTrabajados(y);out.fines=fines;const wk=fines*cat[1];out.wkBruto=wk;out.wk=Math.max(0,Math.min(wk,cat[2]-pres));
  out.total=Math.round((pres+out.wk)*100)/100;if(i<mins.length-1){out.faltan=Math.ceil(mins[i+1]-J);out.sig=TRAMOS[i+1]}return out}
function prodCard(){const p=calcProd(year),c=p.cat;let h=`<div class="prodbox"><div class="ph"><span>💶 Productividad ${year} estimada</span><strong>${eur(p.total)}</strong></div><div class="pl">`;
  h+=`<div>Jornadas DPO: <b>${fmtN(p.A)}</b>${p.ventaAplicada?` + ${p.ventaAplicada} vendidas = <b>${fmtN(p.J)}</b>`:''} · ${p.turno==='noche'?'Noche 1':'Mañana/Tarde'} · ${c[0]} · objetivos ${state.prod.obj} %</div>`;
  if(state.prod.venta>0&&!p.ventaAplicada)h+=`<div class="warn">Días vendidos (${state.prod.venta}) sin sumar: ${p.ventaBloq?`hay asamblea/reunión o formación art. 70 el ${fmt(p.ventaBloq)}`:`hace falta llegar a ${p.minimo} jornadas`}.</div>`;
  if(p.proporcional)h+=`<div>Por debajo del mínimo (${p.minimo}): parte proporcional ${fmtN(p.A)} × ${eur(p.pctTab[0]/100*c[2])} / ${p.minimo}.</div><div>Faltan <b>${p.faltan}</b> jornadas para el tramo 1.1.</div>`;
  else{h+=`<div>Tramo <b>${p.tramo}</b> (${p.pct} %): ${eur(p.impTramo)}${p.inc?` + ${p.inc} % a pie/moto = ${eur(p.pres)}`:''}</div>`;
    h+=`<div>Fines de semana: ${p.fines} × ${eur(c[1])} = ${eur(p.wkBruto)}${p.wk<p.wkBruto?` → se suman ${eur(p.wk)} (tope 100 % = ${eur(c[2])})`:''}</div>`;
    if(p.faltan)h+=`<div>Faltan <b>${p.faltan}</b> jornadas para el tramo ${p.sig}.</div>`;else h+=`<div>Tramo máximo alcanzado.</div>`}
  return h+`<div class="small muted">Importes ${p.impY} del Acuerdo 2026-2029. Cálculo orientativo hasta hoy.</div></div></div>`}
function saveProd(){if(!uid)return;setDoc(doc(db,'users',uid),{prod:state.prod,updatedAt:serverTimestamp()},{merge:true}).catch(fail);show()}
const fmtN=x=>Number.isInteger(x)?String(x):x.toFixed(1).replace('.',',');
function isEmpty(e){return normStatus(e.status)==='auto'&&!e.note&&!(e.horas>0)}
function effective(y,m,d){const k=key(y,m,d),e=state.days[k]||{},b=base(y,m,d),s=normStatus(e.status);const status=s!=='auto'?s:b;return{status,base:b,pref:basePref(y,m,d),note:e.note||'',changed:!!state.days[k]}}
function sigla(s){return SIGLA[s]||(tipo(s)?tipo(s).sigla:'')}
function look(v){if(v.status==='holiday'||v.status==='lf'||v.status==='fl')return v.status;if(v.status===v.base)return v.status==='rest'?'rest':v.status==='holiday'?'holiday':v.status==='lf'?'lf':v.status==='fl'?'fl':'service';return VACATION.has(v.status)?'vac':'mod'}
function label(s){return({auto:'Según cuadrante base',service:'Servicio',rest:'Descanso',holiday:'Trabajo en festivo',lf:'Descanso festivo',fl:'Festivo libre',extra:'Servicio extra'})[s]||CODE_NAME[s]||(tipo(s)?tipo(s).nombre:s)}
// Productividad: suma los días trabajados (S y TF) desde el inicio del periodo hasta hoy (incluido).
function todayKey(){const t=new Date();return key(t.getFullYear(),t.getMonth(),t.getDate())}
function workUntilToday(y,m0,m1){const lim=todayKey();let c=0;for(let m=m0;m<=m1;m++){const n=new Date(Date.UTC(y,m+1,0)).getUTCDate();for(let d=1;d<=n;d++){if(key(y,m,d)>lim)return c;{if(isDpo(effective(y,m,d).status)&&!invalida(key(y,m,d)))c++}}}return c}
function cellFor(y,m,d,out){const v=effective(y,m,d),k=key(y,m,d);const b=document.createElement(out?'div':'button');
  b.className='cell '+look(v)+(v.changed?' changed':'')+(state.colorPref&&v.pref===state.colorPref?' mine':'')+(out?' out':'')+(k===todayKey()?' today':'');
  if(state.colorPref&&v.pref===state.colorPref)b.style.setProperty('--mc',PREF_COLOR[v.pref]);
  const main=document.createElement('div');main.className='main';const number=document.createElement('span');number.className='num';number.textContent=d;const sig=document.createElement('span');sig.className='sig'+(sigla(v.status).length>2?' long':'');sig.textContent=sigla(v.status);main.append(number,sig);paint(main,v.status);
  if(festSet.has(k)){const st=document.createElement('span');st.className='star';st.textContent='★';st.title='Festivo';main.append(st)}
  if(v.note){const dot=document.createElement('span');dot.className='note';dot.textContent='✎';main.append(dot)}{const e2=state.days[k];if(e2&&e2.horas>0){const hh=document.createElement('span');hh.className='hrs';hh.textContent=`⏱${fmtN(e2.horas)}`;main.append(hh)}}
  const strip=document.createElement('div');strip.className='strip';strip.style.background=PREF_COLOR[v.pref]||'#dce4ec';b.append(main,strip);
  if(!out){b.type='button';b.dataset.d=d;if(period&&period.from===k)b.classList.add('pfrom');b.setAttribute('aria-label',`${d} de ${MONTHS[m]}: ${label(v.status)}`);if(selected===d)b.classList.add('sel');b.addEventListener('click',()=>edit(d))}
  return{b,v}}
function isoWeek(y,m,d){const t=new Date(Date.UTC(y,m,d));const dn=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-dn+3);const f=new Date(Date.UTC(t.getUTCFullYear(),0,4));return 1+Math.round(((t-f)/864e5-3+((f.getUTCDay()+6)%7))/7)}
let viewMode='month';
function show(){if(viewMode==='year')return showYear();$('calendar').classList.remove('hide');$('yearView').classList.add('hide');document.querySelector('.week').classList.remove('hide');$('yearBtn').textContent='Año';updateCuadranteInfo();$('monthLabel').textContent=MONTHS[month][0].toUpperCase()+MONTHS[month].slice(1)+' '+year;const cal=$('calendar');cal.replaceChildren();
  const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;const n=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  // Días del mes anterior y siguiente en gris para completar las semanas.
  let cnt=0;const wk=(y,m,d)=>{if(cnt++%7===0){const w=document.createElement('div');w.className='wk';w.textContent=isoWeek(y,m,d);cal.append(w)}};
  for(let i=offset;i>0;i--){const t=new Date(Date.UTC(year,month,1-i));wk(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate());cal.append(cellFor(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate(),true).b)}
  let stats={service:0,rest:0,holiday:0,other:0};
  for(let d=1;d<=n;d++){wk(year,month,d);const {b,v}=cellFor(year,month,d,false);if(v.status==='service'||v.status==='extra')stats.service++;else if(v.status==='rest'||v.status==='lf'||v.status==='fl')stats.rest++;else if(v.status==='holiday')stats.holiday++;else stats.other++;cal.append(b)}
  const tail=(7-(offset+n)%7)%7;for(let i=1;i<=tail;i++){const t=new Date(Date.UTC(year,month+1,i));wk(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate());cal.append(cellFor(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate(),true).b)}
  $('stats').innerHTML=`<div class="stat"><strong>${stats.service}</strong><small>Servicios</small></div><div class="stat"><strong>${stats.rest}</strong><small>Descansos</small></div><div class="stat"><strong>${stats.holiday}</strong><small>Trabajo en festivo</small></div><div class="stat prod"><strong>${workUntilToday(year,month,month)}</strong><small>Días DPO del mes (hasta hoy)</small></div>${dpoCard()}${prodCard()}`;}

function showYear(){$('calendar').classList.add('hide');document.querySelector('.week').classList.add('hide');const yv=$('yearView');yv.classList.remove('hide');yv.replaceChildren();$('monthLabel').textContent=String(year);$('yearBtn').textContent='Mes';updateCuadranteInfo();$('monthCuadrante').textContent='Toca un mes para abrirlo';const tk=todayKey();
  for(let m=0;m<12;m++){const box=document.createElement('div');box.setAttribute('role','button');box.tabIndex=0;box.className='ym'+(m===month?' ymcur':'');const h=document.createElement('h4');h.textContent=MONTHS[m];const g=document.createElement('div');g.className='yg';
    const off=(new Date(Date.UTC(year,m,1)).getUTCDay()+6)%7,n=new Date(Date.UTC(year,m+1,0)).getUTCDate();for(let i=0;i<off;i++){const e=document.createElement('span');e.className='yd e';g.append(e)}
    for(let d=1;d<=n;d++){const v=effective(year,m,d),k=key(year,m,d);const e=document.createElement('span');e.className='yd '+look(v)+(festSet.has(k)?' fest':'')+(k===tk?' today':'')+(v.changed?' chg':'')+(v.pref&&v.pref!=='none'?' pf':'')+(state.colorPref&&v.pref===state.colorPref?' pmine':'');if(v.pref&&v.pref!=='none')e.style.setProperty('--pc',PREF_COLOR[v.pref]);e.textContent=d;paint(e,v.status);e.title=`${d}: ${label(v.status)}`;g.append(e)}
    box.append(h,g);box.onclick=()=>{month=m;viewMode='month';show()};yv.append(box)}
  $('stats').innerHTML=yearStats()}
function dpoCard(){const r=dpoYear(year);const det=`${r.validos} válidos${r.invTotal?` · −${r.invTotal} invalidante${r.invTotal===1?'':'s'}`:''} · ${fmtN(r.horasNo)} h ausencias parciales → −${r.descTotal} día${r.descTotal===1?'':'s'}${r.mixto?` · cambio de turno: convertido a ${r.cur==='noche'?'noche (×0,59)':'diurno (÷0,59)'}`:''}`;
  return `<div class="stat prod"><strong>${fmtN(Math.round(r.neta*10)/10)}</strong><small>DPO ${year} neta (hasta hoy)</small></div><div class="dpodet">${det}</div>`}
function yearStats(){let s=0,r=0,h=0;for(let m=0;m<12;m++){const n=new Date(Date.UTC(year,m+1,0)).getUTCDate();for(let d=1;d<=n;d++){const st=effective(year,m,d).status;if(st==='service'||st==='extra')s++;else if(st==='rest'||st==='lf'||st==='fl')r++;else if(st==='holiday')h++}}
  return `<div class="stat"><strong>${s}</strong><small>Servicios ${year}</small></div><div class="stat"><strong>${r}</strong><small>Descansos ${year}</small></div><div class="stat"><strong>${h}</strong><small>Trabajo en festivo ${year}</small></div>${dpoCard()}${prodCard()}`}

// ---------- Guardado en la nube ----------
const daysCol=()=>collection(db,'users',uid,'days');
const histCol=()=>collection(db,'users',uid,'history');
function clean(e){const h=Math.round(Math.min(24,Math.max(0,Number(e.horas)||0))*4)/4;const ht=HOUR_MAP[e.horasTipo]?e.horasTipo:'';return{status:normStatus(e.status),pref:['auto','none','red','green','yellow'].includes(e.pref)?e.pref:'auto',note:String(e.note||'').trim().slice(0,2000),horas:ht?h:0,horasTipo:h&&ht?ht:''}}
function fail(err){console.error(err);alert('No se pudo guardar en tu cuenta: '+(err&&err.code||err)+'. Revisa la conexión e inténtalo de nuevo.')}
// Cada cambio actualiza el día y añade una entrada al historial (el historial nunca se borra).
function saveDay(k,e,action){const v=clean(e);state.days[k]=v;if(isEmpty(v))delete state.days[k];show();setDoc(doc(daysCol(),k),{...v,updatedAt:serverTimestamp()}).catch(fail);addDoc(histCol(),{date:k,...v,action,at:serverTimestamp()}).catch(fail)}
async function saveMany(entries,action){for(let i=0;i<entries.length;i+=200){const b=writeBatch(db);for(const [k,e] of entries.slice(i,i+200)){const v=clean(e);b.set(doc(daysCol(),k),{...v,updatedAt:serverTimestamp()});b.set(doc(histCol()),{date:k,...v,action,at:serverTimestamp()})}await b.commit()}}

// ---------- Editor de día ----------
// Opciones del editor: frecuentes arriba, todas en la lista con buscador.
const QUICK0=['auto','service','rest','c7','c8','c56','c45','c15','c9','c13','c14','c34','c89','c90','c94','c1','c82'];const quickList=()=>QUICK0.concat(state.tipos.filter(t=>!t.oculto).map(t=>t.id));
const ALLOPTS0=['auto','service','rest','holiday','lf','fl','extra',...CODES.map(([n])=>'c'+n),...EXTRA.map(([v])=>v)];const allOpts=()=>ALLOPTS0.slice(0,7).concat(state.tipos.filter(t=>!t.oculto).map(t=>t.id),ALLOPTS0.slice(7));
function optText(v){if(v==='auto')return'Según cuadrante base';const n=v[0]==='c'?v.slice(1)+' · ':'';return`${n}${label(v)}`}
const norm=t=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
function optBtn(v,cur){const b=document.createElement('button');b.type='button';b.className='opt'+(v===cur?' on':'');const sg=v==='auto'?'↺':sigla(v);b.innerHTML=`<b></b>`;b.firstChild.textContent=sg;b.append(' '+optText(v));if(v!=='auto'){const tg=document.createElement('span');tg.className='dpotag'+(isDpo(v)?' si':'');tg.textContent=isDpo(v)?'DPO ✓':'DPO ✗';b.append(tg)}b.onclick=()=>pick(v);return b}
function renderOpts(){if(selected===null&&!periodMode)return;const k=periodMode?null:key(year,month,selected),cur=periodMode?null:normStatus((state.days[k]||{}).status);
  const q=$('quick');q.replaceChildren();for(const v of quickList()){const b=document.createElement('button');b.type='button';b.className='opt'+(v===cur?' on':'');b.textContent=v==='auto'?'Base':sigla(v);b.title=optText(v);if(v!=='auto')b.style.borderLeft=`6px solid ${customColor(v)||defColor(v)}`;b.onclick=()=>pick(v);q.append(b)}
  const term=norm($('search').value.trim());const list=$('codelist');list.replaceChildren();
  for(const v of allOpts()){const hay=norm(`${sigla(v)} ${v[0]==='c'?v.slice(1):''} ${optText(v)}`);if(term&&!term.split(/\s+/).every(t=>hay.includes(t)))continue;list.append(optBtn(v,cur))}
  if(!list.children.length)list.textContent='Sin resultados';
  if(periodMode){const n=rangeKeys(period.from,period.to).length,t=periodTargets().length;$('curState').textContent=`${n} días en el periodo · se cambiarán ${t}. Toca el tipo para aplicarlo.`;return}
  const v=effective(year,month,selected);$('curState').textContent=`Ahora: ${sigla(v.status)} – ${label(v.status)}${cur==='auto'?' (cuadrante base)':''} · ${isDpo(v.status)?'cuenta DPO ✓':'no cuenta DPO'}`}
function flash(t){const m=$('savedMsg');m.textContent=t;clearTimeout(flash.t);flash.t=setTimeout(()=>m.textContent='',2000)}
// Al tocar un código se guarda al momento (sin botón Guardar).
function pick(v){if(periodMode)return applyPeriod(v);if(selected===null||!uid)return;const k=key(year,month,selected);{const e0=state.days[k]||{};saveDay(k,{status:v,pref:'auto',note:$('note').value,horas:e0.horas,horasTipo:e0.horasTipo},v==='auto'?'restablecer':'guardar')}$('search').value='';renderOpts();flash('Guardado ✓');loadHistory(k)}
let noteTimer=0;let period=null;let periodMode=false;
function parseK(k){const [y,m,d]=k.split('-').map(Number);return[y,m-1,d]}
function rangeKeys(a,b){if(a>b)[a,b]=[b,a];const out=[];let [y,m,d]=parseK(a);for(let i=0;i<400;i++){const k=key(y,m,d);out.push([k,y,m,d]);if(k===b)break;const t=new Date(Date.UTC(y,m,d+1));y=t.getUTCFullYear();m=t.getUTCMonth();d=t.getUTCDate()}return out}
function periodTargets(){const work=$('onlyWork').checked;return rangeKeys(period.from,period.to).filter(([k,y,m,d])=>!work||['service','holiday'].includes(base(y,m,d)))}
function startPeriod(){if(selected===null)return;period={from:key(year,month,selected),to:null};const keep=period;close();period=keep;$('periodBar').classList.remove('hide');$('periodText').textContent=`Desde el ${fmt(period.from)}: toca el último día del periodo`;show()}
function cancelPeriod(){period=null;periodMode=false;$('periodBar').classList.add('hide');show()}
function openPeriodSheet(){periodMode=true;$('periodBar').classList.add('hide');const n=rangeKeys(period.from,period.to).length;const [a,b]=period.from<period.to?[period.from,period.to]:[period.to,period.from];
  $('editTitle').textContent=`Periodo ${fmt(a)} – ${fmt(b)}`;$('periodOpts').classList.remove('hide');$('periodBtn').classList.add('hide');$('noteWrap').classList.add('hide');$('search').value='';$('savedMsg').textContent='';$('editor').classList.remove('hide');document.body.classList.add('sheeton');renderOpts()}
async function applyPeriod(v){const t=periodTargets();if(!t.length)return alert('No hay días de servicio en ese periodo.');if(t.length>31&&!confirm(`Se van a cambiar ${t.length} días. ¿Continuar?`))return;
  try{await saveMany(t.map(([k])=>[k,{...(state.days[k]||{}),status:v,pref:'auto'}]),'periodo');flash(`Aplicado a ${t.length} días ✓`);setTimeout(()=>close(),700)}catch(err){fail(err)}}
let hrsTimer=0,hrsDirty=false;
function saveHours(){clearTimeout(hrsTimer);if(!hrsDirty)return;hrsDirty=false;if(selected===null||!uid)return;const k=key(year,month,selected),e=state.days[k]||{};const h=Number($('hrsNum').value)||0,t=$('hrsTipo').value;if(h>0&&!t){flash('Elige el motivo de las horas');return}
  saveDay(k,{...e,status:normStatus(e.status),pref:'auto',note:$('note').value,horas:t?h:0,horasTipo:t},'horas');flash(h>0&&t?`${fmtN(h)} h guardadas ✓`:'Horas quitadas ✓');renderHoursInfo();loadHistory(k)}
function renderHoursInfo(){const t=$('hrsTipo').value,h=Number($('hrsNum').value)||0;$('hrsInfo').textContent=!t?'':HOUR_MAP[t].inv?'Invalidante: el día no cuenta para DPO (las horas no suman).':!h?'':HOUR_MAP[t].d?'Válidas DPO: la jornada cuenta completa.':'No válidas DPO: suman al contador anual de horas.'}
function saveNote(){clearTimeout(noteTimer);if(selected===null||!uid)return;const k=key(year,month,selected),e=state.days[k]||{};const n=$('note').value.trim().slice(0,2000);if(n===(e.note||''))return;saveDay(k,{status:normStatus(e.status),pref:'auto',note:n,horas:e.horas,horasTipo:e.horasTipo},'guardar');flash('Anotación guardada ✓');loadHistory(k)}
function edit(d){if(period&&!period.to){period.to=key(year,month,d);selected=null;return openPeriodSheet()}if(selected!==null){saveHours();saveNote()}selected=d;{const e1=state.days[key(year,month,d)]||{};$('hrsNum').value=e1.horas>0?e1.horas:'';$('hrsTipo').value=e1.horasTipo||'';renderHoursInfo()}$('periodOpts').classList.add('hide');$('periodBtn').classList.remove('hide');$('noteWrap').classList.remove('hide');const k=key(year,month,d),e=state.days[k]||{};$('editTitle').textContent=`${d} de ${MONTHS[month]} de ${year}`;$('note').value=e.note||'';$('search').value='';$('savedMsg').textContent='';$('editor').classList.remove('hide');document.body.classList.add('sheeton');renderOpts();
  const cell=document.querySelector(`#calendar .cell[data-d="${d}"]`);if(cell){const r=cell.getBoundingClientRect(),limit=window.innerHeight*0.42-10;if(r.bottom>limit||r.top<0)window.scrollBy({top:r.top-Math.max(10,limit-r.height),behavior:'smooth'})}
  document.querySelectorAll('#calendar .cell.sel').forEach(c=>c.classList.remove('sel'));if(cell)cell.classList.add('sel');loadHistory(k)}
function close(){if(selected!==null){saveHours();saveNote()}if(periodMode){periodMode=false;period=null;$('periodOpts').classList.add('hide');$('periodBtn').classList.remove('hide');$('noteWrap').classList.remove('hide');show()}$('editor').classList.add('hide');document.body.classList.remove('sheeton');document.querySelectorAll('#calendar .cell.sel').forEach(c=>c.classList.remove('sel'));selected=null}
async function loadHistory(k){const box=$('history');box.textContent='Cargando historial…';try{const snap=await getDocs(query(histCol(),where('date','==',k)));if(selected===null||key(year,month,selected)!==k)return;const rows=[];snap.forEach(x=>{const v=x.data({serverTimestamps:'estimate'});rows.push({at:v.at&&v.at.toDate?v.at.toDate():null,v})});rows.sort((a,b)=>(b.at||0)-(a.at||0));box.replaceChildren();if(!rows.length){box.textContent='Sin cambios registrados para este día.';return}for(const {at,v} of rows){const li=document.createElement('div');li.className='hrow';const when=at?at.toLocaleString('es-ES',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'pendiente de subir';const st=normStatus(v.status);li.textContent=v.action==='cambio de cuadrante'?`${when} · Cambio de cuadrante a ${nombreC(v.cuadrante)}`:`${when} · ${st==='auto'?'Según cuadrante base':(sigla(st)+' – '+label(st))}${v.note?' · «'+v.note+'»':''}${v.horas>0&&HOUR_MAP[v.horasTipo]?` · ⏱ ${fmtN(v.horas)} h ${HOUR_MAP[v.horasTipo].n}`:''}`;box.append(li)}}catch(err){box.textContent='No se pudo cargar el historial ('+(err.code||err)+').'}}

$('prev').onclick=()=>{if(viewMode==='year')year--;else{month--;if(month<0){month=11;year--}}close();show()};$('next').onclick=()=>{if(viewMode==='year')year++;else{month++;if(month>11){month=0;year++}}close();show()};
$('yearBtn').onclick=()=>{close();viewMode=viewMode==='year'?'month':'year';show()};
// Deslizar el dedo sobre el calendario: izquierda = mes siguiente, derecha = mes anterior.
{let sx=0,sy=0,st=0;const area=$('calendar');
 area.addEventListener('touchstart',e=>{if(e.touches.length!==1)return;sx=e.touches[0].clientX;sy=e.touches[0].clientY;st=Date.now()},{passive:true});
 area.addEventListener('touchend',e=>{const t=e.changedTouches[0];if(!t||!st)return;const dx=t.clientX-sx,dy=t.clientY-sy,dt=Date.now()-st;st=0;
  if(Math.abs(dx)>50&&Math.abs(dx)>1.5*Math.abs(dy)&&dt<800){e.preventDefault();area.classList.remove('swl','swr');void area.offsetWidth;area.classList.add(dx<0?'swl':'swr');$(dx<0?'next':'prev').click()}},{passive:false});}$('close').onclick=close;const queueHours=()=>{hrsDirty=true;clearTimeout(hrsTimer);hrsTimer=setTimeout(saveHours,400)};$('hrsTipo').onchange=()=>{renderHoursInfo();if(Number($('hrsNum').value)>0||!$('hrsTipo').value)queueHours()};$('hrsNum').onchange=queueHours;$('hrsNum').oninput=renderHoursInfo;$('hrsClear').onclick=()=>{$('hrsNum').value='';$('hrsTipo').value='';hrsDirty=true;saveHours()};
(function fillHours(){const s=$('hrsTipo');for(const [lab,dpo] of [['No válidas DPO (restan)',false],['Válidas DPO (cuenta la jornada)',true],['Invalidan el día (reuniones/asambleas)','inv']]){const g=document.createElement('optgroup');g.label=lab;for(const [c,n,d] of HOUR_TYPES)if(d===dpo){const o=document.createElement('option');o.value=c;o.textContent=`${n} · ${c}`;g.append(o)}s.append(g)}})();$('periodBtn').onclick=startPeriod;$('periodCancel').onclick=cancelPeriod;$('onlyWork').onchange=renderOpts;$('search').oninput=renderOpts;$('note').addEventListener('change',()=>{clearTimeout(noteTimer);noteTimer=setTimeout(saveNote,400)});

$('displayName').onchange=e=>{state.name=e.target.value.slice(0,60);if(uid)setDoc(doc(db,'users',uid),{name:state.name,updatedAt:serverTimestamp()},{merge:true}).catch(fail)};
$('export').onclick=()=>{const blob=new Blob([JSON.stringify({app:'noche12',version:2,cuenta:userEmail,exportedAt:new Date().toISOString(),data:state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='mi-cuadrante-noche12.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
$('import').onclick=()=>$('file').click();$('file').onchange=async e=>{const file=e.target.files[0];if(!file||!uid)return;try{if(file.size>2e6)throw Error('Archivo demasiado grande');const obj=JSON.parse(await file.text());if(obj.app!=='noche12'||!obj.data||typeof obj.data.days!=='object'||Array.isArray(obj.data.days))throw Error('Formato de copia no válido');const entries=Object.entries(obj.data.days).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object');if(!confirm(`¿Importar ${entries.length} días de esta copia a tu cuenta? Los días que ya tengas anotados se sustituirán por los de la copia.`))return;await saveMany(entries,'importar');alert('Copia importada correctamente')}catch(err){alert('No se pudo importar: '+(err.message||err))}finally{e.target.value=''}};
$('resetAll').onclick=async()=>{if(!uid)return;const entries=Object.keys(state.days).map(k=>[k,{status:'auto',pref:'auto',note:''}]);if(!entries.length)return alert('No tienes cambios que restablecer.');if(!confirm(`¿Restablecer tus ${entries.length} días anotados al cuadrante base? Quedará registrado en el historial.`))return;try{await saveMany(entries,'restablecer todo')}catch(err){fail(err)}};
$('printBtn').onclick=()=>window.print();

// ---------- Migración de anotaciones locales (versión sin cuenta) ----------
async function migrateLocal(){try{if(localStorage.getItem(LOCAL_KEY+'-migrated'))return;const d=JSON.parse(localStorage.getItem(LOCAL_KEY)||'null');const entries=d&&d.days&&typeof d.days==='object'?Object.entries(d.days).filter(([k,v])=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&v&&typeof v==='object'):[];if(!entries.length)return;if(!confirm(`En este dispositivo hay ${entries.length===1?'1 día anotado':entries.length+' días anotados'} con la versión anterior. ¿Subirlos a tu cuenta (${userEmail})?`)){localStorage.setItem(LOCAL_KEY+'-migrated','no');return}await saveMany(entries,'migrar');localStorage.setItem(LOCAL_KEY+'-migrated',uid);alert('Anotaciones subidas a tu cuenta.')}catch(err){fail(err)}}

// ---------- Cuadrante asignado y selector ----------
function fmt(k){const [y,m,d]=k.split('-');return `${d}/${m}/${y}`}
function nombreC(c){return c&&CUADRANTES[c]?CUADRANTES[c].nombre:'Sin cuadrante'}
function renderLegend(){const box=$('legTypes');box.replaceChildren();const items=[['service','Servicio (S)'],['rest','Descanso (L)'],['holiday','Trabajo en festivo (TF)'],['lf','Descanso festivo (LF)'],['fl','Festivo libre (F)'],['c56','Vacaciones (V)'],['c45','Vacaciones antigüedad (Va)']].map(([k,t])=>[customColor(k)||defColor(k),t]);items.push(['#d83a38','Día modificado']);for(const t of state.tipos.filter(t=>!t.oculto))items.push([t.color,`${t.nombre} (${t.sigla})`]);for(const [c,t] of items){const sp=document.createElement('span');const i=document.createElement('i');i.className='swatch';i.style.background=c;sp.append(i,' '+t);box.append(sp)}}
function updateCuadranteInfo(){renderLegend();const today=cuadranteOn(todayKey());$('subtitle').textContent=`${nombreC(today)} · Calendario personal`;
  const n=new Date(Date.UTC(year,month+1,0)).getUTCDate();const seen=[];for(let d=1;d<=n;d++){const c=cuadranteOn(key(year,month,d));if(!seen.length||seen[seen.length-1].c!==c)seen.push({c,d})}
  $('monthCuadrante').textContent=seen.length>1?seen.map(x=>`${nombreC(x.c)} desde el ${x.d}`).join(' · '):`Cuadrante: ${nombreC(seen[0]&&seen[0].c)}`;
  const hasPref=state.asig.some(a=>rotFor(a.c));document.querySelectorAll('.prefleg').forEach(e=>e.classList.toggle('hide',!hasPref));$('colorBox').classList.toggle('hide',!hasPref);$('mineLeg').classList.toggle('hide',!hasPref||!state.colorPref)}
const sel={step:1,tipo:null,c:null,forced:false};
function mondayOf(k){const [y,m,d]=k.split('-').map(Number);const t=new Date(Date.UTC(y,m-1,d));const dow=(t.getUTCDay()+6)%7;t.setUTCDate(t.getUTCDate()-dow);return t}
function openSelector(forced){sel.step=1;sel.tipo=null;sel.c=null;sel.forced=!!forced;document.body.classList.toggle('needc',sel.forced);$('selector').classList.remove('hide');$('selClose').classList.toggle('hide',sel.forced);renderSelector();$('selector').scrollIntoView({behavior:'smooth',block:'start'})}
function closeSelector(){if(sel.forced)return;$('selector').classList.add('hide')}
function chip(st,today){const e=document.createElement('span');e.className='chip2 '+(({rest:'rest',lf:'lf',fl:'fl',holiday:'holiday'})[st]||'service')+(today?' today':'');e.textContent=sigla(st);paint(e,st);return e}
function renderSelector(){const box=$('selBody');box.replaceChildren();const h=document.createElement('p');h.className='muted';
  const steps=[[1,'Tipo'],[2,'Tu cuadrante'],['color','Tu color'],[3,'Desde cuándo']].filter(x=>(x[0]!=='color'||(sel.c&&rotFor(sel.c)))&&(x[0]!==3||state.asig.length));$('selSteps').textContent=steps.map(([k,t])=>(k===sel.step?'● ':'○ ')+t).join('   ');
  if(sel.step===1){h.textContent='¿Qué turno tienes?';box.append(h);for(const [t,desc] of TIPOS){const b=document.createElement('button');b.className='optbtn';b.innerHTML=`<strong>${t}</strong><small>${desc}</small>`;b.onclick=()=>{sel.tipo=t;sel.step=2;renderSelector()};box.append(b)}}
  else if(sel.step===2){const tk=todayKey(),mon=mondayOf(tk);h.textContent=`Toca la fila que coincide con lo que te toca. Se muestran 2 semanas desde el lunes ${mon.getUTCDate()}/${mon.getUTCMonth()+1}/${mon.getUTCFullYear()}.`;box.append(h);
    const grid=document.createElement('div');grid.className='selgrid';const head=document.createElement('div');head.className='selrow head';head.append(document.createElement('span'));
    const days=[];for(let i=0;i<14;i++){const t=new Date(mon);t.setUTCDate(t.getUTCDate()+i);days.push([t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate()])}
    for(const [y,m,d] of days){const e=document.createElement('span');e.className='dh'+(key(y,m,d)===tk?' today':'');e.innerHTML=`${'LMXJVSD'[(new Date(Date.UTC(y,m,d)).getUTCDay()+6)%7]}<br>${d}`;head.append(e)}grid.append(head);
    for(const c of Object.keys(CUADRANTES).filter(c=>CUADRANTES[c].tipo===sel.tipo)){const row=document.createElement('button');row.className='selrow';const lab=document.createElement('span');lab.className='rl';lab.textContent=CUADRANTES[c].nombre.replace(sel.tipo+' ','')||CUADRANTES[c].nombre;row.append(lab);for(const [y,m,d] of days)row.append(chip(baseFor(c,y,m,d),key(y,m,d)===tk));row.onclick=()=>{sel.c=c;if(rotFor(c)){sel.step='color';renderSelector()}else afterPick()};grid.append(row)}box.append(grid);box.append(backBtn())}
  else if(sel.step==='color'){h.textContent='¿Cuál es tu color de preferencia? Los días en que tu color tiene preferencia se resaltarán en el calendario.';box.append(h);const g=document.createElement('div');g.className='colorbtns';for(const [v,t] of [['red','Rojo'],['green','Verde'],['yellow','Amarillo']]){const b=document.createElement('button');b.textContent=t;b.style.background=PREF_COLOR[v];if(v==='yellow')b.style.color='#14263b';b.onclick=()=>{saveColor(v);afterPick()};g.append(b)}box.append(g);const skip=document.createElement('button');skip.className='link';skip.style.display='block';skip.style.margin='12px 0';skip.textContent='No lo sé / prefiero no elegir';skip.onclick=()=>afterPick();box.append(skip);const bk=backBtn();bk.onclick=()=>{sel.step=2;renderSelector()};box.append(bk)}
  else{h.textContent=`Has elegido ${CUADRANTES[sel.c].nombre}. ¿Desde qué día? Los días anteriores mantienen tu cuadrante anterior.`;box.append(h);const inp=document.createElement('input');inp.type='date';inp.id='selDate';inp.value=todayKey();box.append(inp);const ok=document.createElement('button');ok.className='primary';ok.textContent='Guardar cambio de cuadrante';ok.onclick=()=>{const v=$('selDate').value;if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return alert('Elige una fecha.');saveAsig(sel.c,v)};const a=document.createElement('div');a.className='actions';const bk=backBtn();bk.onclick=()=>{sel.step=rotFor(sel.c)?'color':2;renderSelector()};a.append(bk,ok);box.append(a)}
  const hist=$('selHist');hist.replaceChildren();if(state.asig.length){const t=document.createElement('h3');t.textContent='Tus cuadrantes';hist.append(t);for(const x of state.asig){const r=document.createElement('div');r.className='hrow';r.textContent=x.desde<='2000-01-01'?`${nombreC(x.c)} (inicial)`:`${nombreC(x.c)} desde el ${fmt(x.desde)}`;hist.append(r)}}}
function afterPick(){if(!state.asig.length)saveAsig(sel.c,'2000-01-01');else{sel.step=3;renderSelector()}}
function backBtn(){const b=document.createElement('button');b.textContent='Atrás';b.onclick=()=>{sel.step--;renderSelector()};return b}
function saveAsig(c,desde){if(!uid)return;const a=state.asig.filter(x=>x.desde!==desde).concat([{c,desde}]).sort((x,y)=>x.desde<y.desde?-1:1);state.asig=a;sel.forced=false;document.body.classList.remove('needc');$('selector').classList.add('hide');show();
  setDoc(doc(db,'users',uid),{asignaciones:a,updatedAt:serverTimestamp()},{merge:true}).catch(fail);addDoc(histCol(),{date:desde<='2000-01-01'?todayKey():desde,action:'cambio de cuadrante',cuadrante:c,status:'auto',pref:'auto',note:'',at:serverTimestamp()}).catch(fail)}
$('changeC').onclick=()=>{$('settings').classList.add('hide');openSelector(false)};
$('todayBtn').onclick=()=>{const t=new Date();close();viewMode='month';year=t.getFullYear();month=t.getMonth();show();const c=document.querySelector('#calendar .cell.today');if(c)c.scrollIntoView({behavior:'smooth',block:'center'})};
function applyTheme(){let t='auto';try{t=localStorage.getItem('theme')||'auto'}catch{}$('theme').value=t;const dark=t==='dark'||(t==='auto'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);document.body.classList.toggle('dark',dark);const m=document.querySelector('meta[name=theme-color]');if(m)m.content=dark?'#0b1118':'#102e50'}
$('theme').onchange=e=>{try{localStorage.setItem('theme',e.target.value)}catch{}applyTheme()};applyTheme();if(window.matchMedia)matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',applyTheme);
$('settingsBtn').onclick=()=>{const p=$('settings');p.classList.toggle('hide');if(!p.classList.contains('hide'))p.scrollIntoView({behavior:'smooth',block:'start'})};$('settingsClose').onclick=()=>$('settings').classList.add('hide');
$('colorPref').onchange=e=>saveColor(e.target.value);
function saveColor(c){state.colorPref=['red','green','yellow'].includes(c)?c:'';$('colorPref').value=state.colorPref;show();if(uid)setDoc(doc(db,'users',uid),{colorPref:state.colorPref,updatedAt:serverTimestamp()},{merge:true}).catch(fail)}$('selClose').onclick=closeSelector;

// ---------- Paleta de colores y tipos propios ----------
const HEX=/^#[0-9a-f]{6}$/i;
function saveStyle(){if(!uid)return;setDoc(doc(db,'users',uid),{colores:Object.entries(state.colores).map(([k,c])=>({k,c})),tipos:state.tipos,updatedAt:serverTimestamp()},{merge:true}).catch(fail);show();renderPalette();if(selected!==null||periodMode)renderOpts()}
function colorRow(k,name){const r=document.createElement('div');r.className='crow';const sw=document.createElement('span');sw.className='sw';const c=customColor(k)||defColor(k);sw.style.background=c;sw.style.color=textOn(c);sw.textContent=sigla(k);
  const nm=document.createElement('span');nm.className='nm';nm.textContent=name;const inp=document.createElement('input');inp.type='color';inp.value=c;inp.setAttribute('aria-label','Color de '+name);
  inp.oninput=()=>{sw.style.background=inp.value;sw.style.color=textOn(inp.value)};inp.onchange=()=>{state.colores[k]=inp.value.toLowerCase();saveStyle()};
  r.append(sw,nm,inp);if(state.colores[k]){const rs=document.createElement('button');rs.textContent='↺';rs.title='Color original';rs.onclick=()=>{delete state.colores[k];saveStyle()};r.append(rs)}return r}
function renderPalette(){const cl=$('colorList');if(!cl)return;cl.replaceChildren();for(const k of ['service','rest','holiday','lf','fl','extra','c56','c45'])cl.append(colorRow(k,label(k)));
  const term=norm($('colorSearch').value.trim());const cc=$('colorCodes');cc.replaceChildren();
  for(const [k,n,t] of [...CODES.map(([n,t])=>['c'+n,n,t]),...EXTRA.map(([v,t])=>[v,v.slice(1),t])]){if(k==='c56'||k==='c45')continue;const hay=norm(`${sigla(k)} ${n} ${t}`);if(!term&&!state.colores[k])continue;if(term&&!term.split(/\s+/).every(x=>hay.includes(x)))continue;cc.append(colorRow(k,`${n} · ${t}`))}
  const tl=$('tipoList');tl.replaceChildren();const vis=state.tipos.filter(t=>!t.oculto);if(!vis.length){tl.textContent='Aún no has creado ninguno.'}
  for(const t of vis){const r=document.createElement('div');r.className='crow';const sw=document.createElement('span');sw.className='sw';sw.style.background=t.color;sw.style.color=textOn(t.color);sw.textContent=t.sigla;
    const nm=document.createElement('span');nm.className='nm';nm.textContent=t.nombre+(t.cuenta?' · cuenta productividad':'');const inp=document.createElement('input');inp.type='color';inp.value=t.color;inp.onchange=()=>{t.color=inp.value.toLowerCase();saveStyle()};
    const del=document.createElement('button');del.textContent='Quitar';del.onclick=()=>{const used=Object.values(state.days).filter(e=>e.status===t.id).length;if(!confirm(used?`«${t.nombre}» está anotado en ${used} día(s). Se quitará del editor, pero esos días lo conservan.`:`¿Quitar «${t.nombre}»?`))return;t.oculto=true;saveStyle()};
    r.append(sw,nm,inp,del);tl.append(r)}}
$('colorSearch').oninput=renderPalette;
(function fillCats(){const s=$('pCat');for(const [k,[n]] of Object.entries(CATS)){const o=document.createElement('option');o.value=k;o.textContent=n;s.append(o)}s.value='policia'})();
$('pCat').onchange=e=>{state.prod.cat=e.target.value;saveProd()};$('pObj').onchange=e=>{state.prod.obj=e.target.value;saveProd()};$('pVenta').onchange=e=>{state.prod.venta=parseInt(e.target.value)||0;saveProd()};$('pPie').onchange=e=>{state.prod.pie=Math.max(0,Math.min(400,parseInt(e.target.value)||0));saveProd()};
$('ntAdd').onclick=()=>{const sg=$('ntSigla').value.trim().toUpperCase().slice(0,4),nm=$('ntNombre').value.trim().slice(0,40),c=$('ntColor').value.toLowerCase();
  if(!sg||!nm)return alert('Escribe la sigla y el nombre del tipo.');const usadas=new Set([...Object.values(SIGLA),...state.tipos.filter(t=>!t.oculto).map(t=>t.sigla)]);if(usadas.has(sg))return alert(`La sigla «${sg}» ya existe. Elige otra.`);
  state.tipos.push({id:'u_'+Date.now().toString(36),sigla:sg,nombre:nm,color:HEX.test(c)?c:'#0e7490',cuenta:$('ntCuenta').checked,oculto:false});$('ntSigla').value='';$('ntNombre').value='';$('ntCuenta').checked=false;saveStyle()};

// ---------- Importar servicios (Excel "Consulta servicios ordinarios") ----------
// Se lee en el propio dispositivo; solo se guardan tipos de día, horas y observaciones.
async function unzip(buf){const dv=new DataView(buf),u8=new Uint8Array(buf);let e=-1;for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-70000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}if(e<0)throw Error('No es un archivo Excel (.xlsx) válido');
  const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const files={};const td=new TextDecoder();
  for(let i=0;i<n;i++){const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);const name=td.decode(u8.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
    files[name]=async()=>{const lnl=dv.getUint16(off+26,true),lxl=dv.getUint16(off+28,true);const data=u8.subarray(off+30+lnl+lxl,off+30+lnl+lxl+csize);if(method===0)return td.decode(data);if(method!==8)throw Error('Compresión no soportada');
      const ds=new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')));return td.decode(await ds.arrayBuffer())}}
  return files}
const xdec=v=>typeof v==='string'?v.replace(/_x([0-9a-fA-F]{4})_/g,(m,h)=>String.fromCharCode(parseInt(h,16))).trim():v;
async function readXlsx(file){const files=await unzip(await file.arrayBuffer());const P=new DOMParser();const ss=[];const T=(el,n)=>el.getElementsByTagNameNS('*',n);const X=async f=>P.parseFromString((await files[f]()).replace(/^\uFEFF/,''),'application/xml');
  if(files['xl/sharedStrings.xml']){const d=await X('xl/sharedStrings.xml');for(const si of T(d,'si'))ss.push([...T(si,'t')].map(t=>t.textContent).join(''))}
  const sheetName=Object.keys(files).filter(f=>/^xl\/worksheets\/[^/]+\.xml$/.test(f)).sort()[0];if(!sheetName)throw Error('El Excel no tiene hojas');
  const d=await X(sheetName);const rows=[];const col=r=>{let n=0;for(const ch of r.replace(/\d+/g,''))n=n*26+ch.charCodeAt(0)-64;return n-1};
  for(const row of T(d,'row')){const out=[];let ci=0;for(const c of T(row,'c')){const t=c.getAttribute('t'),v=T(c,'v')[0];let val=null;
      if(t==='s')val=v?ss[parseInt(v.textContent)]:null;else if(t==='inlineStr')val=[...T(c,'t')].map(x=>x.textContent).join('');else if(v)val=t==='str'||t==='b'?v.textContent:Number(v.textContent);
      const ref=c.getAttribute('r');ci=ref?col(ref):ci;out[ci++]=xdec(val)}rows.push(out)}return rows}
// Servicios con traducción directa (código de servicio de 4 dígitos -> tipo del calendario).
const IMP_MAP={500:'rest',1295:'lf',1294:'lf',515:'c56',545:'s545',1327:'s1327',519:'s519',518:'s518',593:'s593',655:'s655',1043:'s1043',601:'c9',645:'c45',611:'c3',670:'c85',700:'c81',3010:'c104'};
const IMP_NOTE={1038:'Curso CIFSE/Escuela',1037:'Reconocimiento médico',1302:'Tiro'};
function impFecha(v){if(typeof v==='number'){const t=new Date(Date.UTC(1899,11,30)+Math.round(v)*864e5);return key(t.getUTCFullYear(),t.getUTCMonth(),t.getUTCDate())}const m=String(v||'').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:null}
function impHoras(a,b){const f=x=>{const m=String(x||'').match(/(\d{1,2}):(\d{2})/);return m?+m[1]*60+ +m[2]:null};const x=f(a),y=f(b);if(x===null||y===null)return 0;let t=y-x;if(t<=0)t+=1440;return t/60}
function impStatus(code,cont,dpo){if(IMP_MAP[code])return IMP_MAP[code];const cs=String(cont||'').split(/[,\s]+/).filter(Boolean).map(Number);const worked=dpo==='Si';
  if(worked&&cs.every(n=>n===4||n===5))return cs.includes(4)?'holiday':'service';
  for(const n of cs){if(n===4||n===5||n===103)continue;if(CODE_NAME['c'+n])return 'c'+n}
  if(cs.includes(4)&&!worked)return 'c4';return worked?'service':null}
async function importServicios(file){const rows=await readXlsx(file);const hi=rows.findIndex(r=>r&&r.includes('Principal')&&r.includes('Fecha'));if(hi<0)throw Error('No parece el informe "Consulta servicios ordinarios" (no encuentro las columnas Principal y Fecha)');
  const H=rows[hi],ix=n=>H.indexOf(n);const C={pr:ix('Principal'),fe:ix('Fecha'),cod:ix('Cod.'),srv:ix('Servicio del cuerpo'),hi:ix('H. Inicio'),hf:ix('H. Fin'),obs:ix('Observaciones'),cont:ix('Contador'),dpo:ix('Valido DPO')};
  const days={},sinMapa={};let leidos=0,minK=null,maxK=null;
  for(const r of rows.slice(hi+1)){if(!r)continue;const k=impFecha(r[C.fe]);if(!k)continue;leidos++;minK=!minK||k<minK?k:minK;maxK=!maxK||k>maxK?k:maxK;let code=parseInt(r[C.cod])||0;if(code>=10000)code%=10000;
    const e=days[k]||(days[k]={status:'auto',note:[],horas:0,horasTipo:''});const obs=r[C.obs];
    if(r[C.pr]==='Si'){const st=impStatus(code,r[C.cont],r[C.dpo]);if(st)e.status=st;else{sinMapa[`${code} ${r[C.srv]}`]=(sinMapa[`${code} ${r[C.srv]}`]||0)+1;e.note.push(String(r[C.srv]||code))}if(IMP_NOTE[code])e.note.push(IMP_NOTE[code])}
    else if(HOUR_MAP[String(code)]){const h=impHoras(r[C.hi],r[C.hf]);if(!e.horasTipo){e.horasTipo=String(code);e.horas=h}else if(HOUR_MAP[e.horasTipo].d===HOUR_MAP[String(code)].d&&HOUR_MAP[e.horasTipo].inv===HOUR_MAP[String(code)].inv){e.horas+=h;e.note.push(`Incluye ${fmtN(h)} h código ${code}`)}else e.note.push(`${fmtN(h)} h ${HOUR_MAP[String(code)].n}`)}
    else if(IMP_NOTE[code])e.note.push(IMP_NOTE[code]);
    if(obs)e.note.push(String(obs).slice(0,300))}
  const entries=[],cuenta={};for(const [k,e] of Object.entries(days).sort()){const [y,m,d]=parseK(k);let st=e.status;if(st!=='auto'&&st===base(y,m,d))st='auto';const note=[...new Set(e.note)].join(' · ').slice(0,2000);if(st==='auto'&&!note&&!e.horas)continue;
    entries.push([k,{status:st,pref:'auto',note,horas:Math.round(e.horas*4)/4,horasTipo:e.horas?e.horasTipo:''}]);if(st!=='auto'){const sg=sigla(st);cuenta[sg]=(cuenta[sg]||0)+1}}
  return{entries,cuenta,sinMapa,leidos,dias:Object.keys(days).length,minK,maxK}}
$('importXls').onclick=()=>$('fileXls').click();
$('fileXls').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!uid)return;try{const r=await importServicios(f);
  const lista=Object.entries(r.cuenta).sort((a,b)=>b[1]-a[1]).map(([s,n])=>`${s} ${n}`).join(', ');const sm=Object.entries(r.sinMapa);
  const msg=`Informe del ${fmt(r.minK)} al ${fmt(r.maxK)}: ${r.dias} días leídos.\n\nSe guardarán ${r.entries.length} días que difieren de tu cuadrante o llevan horas/notas${lista?`:\n${lista}`:''}.${sm.length?`\n\nSin tipo equivalente (se guardan como nota): ${sm.map(([k,n])=>`${k} (${n})`).join('; ')}`:''}\n\nLos días que ya tengas anotados en esas fechas se sustituirán. ¿Continuar?`;
  if(!r.entries.length)return alert(`Informe leído (${r.dias} días): todo coincide con tu cuadrante, no hay nada que guardar.`);
  if(!confirm(msg))return;await saveMany(r.entries,'importar servicios');alert(`Importados ${r.entries.length} días ✓`)}catch(err){alert('No se pudo importar: '+(err.message||err))}};

// ---------- Configuración central (la edita el administrador) ----------
const HARD_FEST={2027:{fest:FEST_2027,asig:{'noche-1-1':ASIG['noche-1-1'],'noche-1-2':ASIG['noche-1-2'],d1:ASIG[1],d2:ASIG[2],d3:ASIG[3],d4:ASIG[4],d5:ASIG[5],d6:ASIG[6]},ovr:{d2:OVR[2],d6:OVR[6]}}};
const FEST_COLS=[['noche-1-1','N1-1'],['noche-1-2','N1-2'],['d1','C1'],['d2','C2'],['d3','C3'],['d4','C4'],['d5','C5'],['d6','C6']];
function festYears(){return Object.assign({},HARD_FEST,state.cfg.festivos||{})}
function rebuildFest(){const Y=festYears();const fd=new Set(),as={'noche-1-1':new Set(),'noche-1-2':new Set(),fsl:new Set()},ov={};for(let i=1;i<=6;i++){as[i]=new Set();ov[i]={}}
  for(const y of Object.values(Y)){(y.fest||[]).forEach(d=>fd.add(d));for(const [k,l] of Object.entries(y.asig||{})){const kk=k.startsWith('d')?k.slice(1):k;if(as[kk])(l||[]).forEach(d=>as[kk].add(d))}for(const [k,o] of Object.entries(y.ovr||{})){const n=k.replace('d','');if(ov[n])Object.assign(ov[n],o)}}
  festDia=fd;festSet=new Set([...fd,...as['noche-1-1'],...as['noche-1-2']]);ASIG_SET=as;OVR=ov}
const unsubCfg=[];
function startConfig(){unsubCfg.forEach(f=>f());unsubCfg.length=0;
  unsubCfg.push(onSnapshot(doc(db,'config','global'),s=>{const d=s.exists()?s.data():{};state.cfg.aviso=d.aviso||null;state.cfg.rotacion=d.rotacion||{};renderAviso();show()},()=>{}));
  unsubCfg.push(onSnapshot(collection(db,'festivos'),q=>{const f={};q.forEach(x=>{if(/^\d{4}$/.test(x.id))f[x.id]=x.data()});state.cfg.festivos=f;rebuildFest();show()},()=>{}));
  unsubCfg.push(onSnapshot(collection(db,'importes'),q=>{const f={};q.forEach(x=>{if(/^\d{4}$/.test(x.id))f[x.id]=x.data()});state.cfg.importes=f;show()},()=>{}));
  unsubCfg.push(onSnapshot(doc(db,'config','listado'),s=>{state.listado=s.exists()?s.data():null;renderListadoView()},()=>{state.listado=null;renderListadoView()}));
  getDoc(doc(db,'admins',uid)).then(s=>{state.admin=s.exists();$('adminBtn').classList.toggle('hide',!state.admin);if(state.admin)renderAdmin()}).catch(()=>{state.admin=false})}
function accesoDenegado(){getDoc(doc(db,'blocked',uid)).then(s=>$('denyTxt').textContent=s.exists()?'Tu cuenta está bloqueada. Habla con el administrador de la app.':'Tu correo no está autorizado para usar la app. Pide al administrador que lo añada.').catch(()=>$('denyTxt').textContent='No tienes acceso. Habla con el administrador de la app.');$('deny').classList.remove('hide');$('app').classList.add('hide')}
function stopConfig(){$('deny').classList.add('hide');unsubCfg.forEach(f=>f());unsubCfg.length=0;state.cfg={};state.admin=false;state.listado=null;rebuildFest();$('adminBtn').classList.add('hide');$('adminPanel').classList.add('hide');$('aviso').classList.add('hide')}
// Aviso para todos
function renderAviso(){const a=state.cfg.aviso,box=$('aviso');let off='';try{off=localStorage.getItem('avisoVisto')||''}catch{}if(!a||!a.activo||!a.texto||off===String(a.id)){box.classList.add('hide');return}$('avisoTxt').textContent=a.texto;box.classList.remove('hide')}
$('avisoX').onclick=()=>{const a=state.cfg.aviso;try{localStorage.setItem('avisoVisto',String(a&&a.id))}catch{}$('aviso').classList.add('hide')};
// Listado por colores (vista de consulta)
const COLN={red:'Rojo',green:'Verde',yellow:'Amarillo',none:'Sin color'};
function renderListadoView(){const L=state.listado,box=$('listadoView');const ok=L&&(L.visible||state.admin)&&Array.isArray(L.items)&&L.items.length;$('listadoBox').classList.toggle('hide',!ok);if(!ok)return;box.replaceChildren();
  for(const c of ['red','green','yellow','none']){const it=L.items.filter(x=>(x.c||'none')===c).map(x=>x.n).sort((a,b)=>a.localeCompare(b,'es'));if(!it.length)continue;const g=document.createElement('div');g.className='lgrp';const h=document.createElement('h4');h.innerHTML=`<i class="swatch" style="background:${PREF_COLOR[c]||'#dce4ec'}"></i> ${COLN[c]} (${it.length})`;const ul=document.createElement('div');ul.className='lnames';ul.textContent=it.join(' · ');g.append(h,ul);box.append(g)}}

// ---------- Panel de administración ----------
const ROT_CUADS=Object.keys(CUADRANTES);
function el(tag,attrs={},...kids){const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(k==='on')Object.entries(v).forEach(([ev,f])=>e.addEventListener(ev,f));else if(k in e&&k!=='list')e[k]=v;else e.setAttribute(k,v)}e.append(...kids.filter(x=>x!=null));return e}
function okMsg(id,t){const m=$(id);m.textContent=t;clearTimeout(m._t);m._t=setTimeout(()=>m.textContent='',2500)}
function renderAdmin(){if(!state.admin)return;
  // Aviso
  const a=state.cfg.aviso||{};$('admAvisoTxt').value=a.texto||'';$('admAvisoOn').checked=!!a.activo;
  // Listado
  const L=state.listado||{visible:false,items:[]};$('admListVisible').checked=!!L.visible;const lb=$('admList');lb.replaceChildren();(L.items||[]).forEach(x=>lb.append(listRow(x.n,x.c)));
  // Registro
  getDoc(doc(db,'config','registro')).then(s=>{const r=s.exists()?s.data():{};$('admRegSolo').checked=!!r.solo;$('admRegMails').value=(r.correos||[]).join('\n')}).catch(()=>{});
  // Rotación
  const rb=$('admRot');rb.replaceChildren();for(const c of ROT_CUADS){const r=(state.cfg.rotacion||{})[c]||(c==='noche-1-2'?{activa:true,inicio:'2026-12-25',orden:['yellow','red','green'],periodo:14}:{activa:false,inicio:'',orden:['yellow','red','green'],periodo:14});
    const sel=i=>{const s=el('select',{});for(const [v,t] of [['red','Rojo'],['green','Verde'],['yellow','Amarillo']])s.append(el('option',{value:v,textContent:t}));s.value=(r.orden||[])[i]||['yellow','red','green'][i];return s};
    rb.append(el('div',{className:'arow','data-c':c},el('label',{className:'chk'},el('input',{type:'checkbox',checked:r.activa!==false&&!!r.inicio}),' '+CUADRANTES[c].nombre),el('input',{type:'date',value:r.inicio||''}),sel(0),sel(1),sel(2),el('input',{type:'number',min:1,max:60,value:r.periodo||14,title:'Días por periodo'})))}
  loadFestAdmin();loadImpAdmin()}
function listRow(n='',c='none'){const s=el('select',{});for(const [v,t] of Object.entries(COLN))s.append(el('option',{value:v,textContent:t}));s.value=c||'none';const r=el('div',{className:'arow'},el('input',{type:'text',value:n,placeholder:'Nombre y apellidos',maxLength:60}),s,el('button',{textContent:'✕',title:'Quitar',on:{click:()=>r.remove()}}));return r}
$('admListAdd').onclick=()=>{const r=listRow();$('admList').append(r);r.querySelector('input').focus()};
$('admListSave').onclick=()=>{const items=[...$('admList').children].map(r=>({n:r.querySelector('input').value.trim().slice(0,60),c:r.querySelector('select').value})).filter(x=>x.n);setDoc(doc(db,'config','listado'),{visible:$('admListVisible').checked,items,updatedAt:serverTimestamp()}).then(()=>okMsg('admListMsg',`Guardado ✓ (${items.length})`)).catch(fail)};
$('admAvisoSave').onclick=()=>{const t=$('admAvisoTxt').value.trim().slice(0,500);setDoc(doc(db,'config','global'),{aviso:{texto:t,activo:$('admAvisoOn').checked&&!!t,id:Date.now()},updatedAt:serverTimestamp()},{merge:true}).then(()=>okMsg('admAvisoMsg','Aviso publicado ✓')).catch(fail)};
$('admRegSave').onclick=()=>{const correos=[...new Set($('admRegMails').value.split(/[\s,;]+/).map(x=>x.trim().toLowerCase()).filter(x=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];const solo=$('admRegSolo').checked;
  if(solo&&!correos.includes((userEmail||'').toLowerCase()))return alert('Incluye también tu propio correo en la lista, o te quedarías sin acceso.');
  setDoc(doc(db,'config','registro'),{solo,correos,updatedAt:serverTimestamp()}).then(()=>okMsg('admRegMsg',`Guardado ✓ (${correos.length} correos)`)).catch(fail)};
$('admRotSave').onclick=()=>{const rot={};for(const r of $('admRot').children){const [chk]=r.querySelectorAll('input[type=checkbox]');const [ini]=r.querySelectorAll('input[type=date]');const sels=[...r.querySelectorAll('select')].map(s=>s.value);const per=r.querySelector('input[type=number]');rot[r.dataset.c]={activa:chk.checked&&!!ini.value,inicio:ini.value||'',orden:sels,periodo:Math.max(1,parseInt(per.value)||14)}}
  setDoc(doc(db,'config','global'),{rotacion:rot,updatedAt:serverTimestamp()},{merge:true}).then(()=>okMsg('admRotMsg','Rotación guardada ✓')).catch(fail)};
// Festivos por año
function loadFestAdmin(){const y=String(parseInt($('admFestYear').value)||new Date().getFullYear()+1);$('admFestYear').value=y;const F=festYears()[y]||{fest:[],asig:{},ovr:{}};const box=$('admFest');box.replaceChildren();
  box.append(el('div',{className:'arow head'},el('span',{textContent:'Fecha'}),...FEST_COLS.map(([,t])=>el('span',{textContent:t})),el('span',{})));
  for(const d of [...(F.fest||[])].sort())box.append(festRow(d,F));const ob=$('admOvr');ob.replaceChildren();for(const [k,o] of Object.entries(F.ovr||{}))for(const [d,t] of Object.entries(o||{}))ob.append(ovrRow(k,d,t))}
function festRow(d='',F={asig:{}}){const r=el('div',{className:'arow fr'},el('input',{type:'date',value:d}),...FEST_COLS.map(([k])=>el('input',{type:'checkbox',checked:!!(F.asig&&F.asig[k]&&F.asig[k].includes(d)),'data-k':k})),el('button',{textContent:'✕',on:{click:()=>r.remove()}}));return r}
function ovrRow(k='d1',d='',t='rest'){const sc=el('select',{});for(let i=1;i<=6;i++)sc.append(el('option',{value:'d'+i,textContent:'Mañana/Tarde '+i}));sc.value=k;const st=el('select',{});st.append(el('option',{value:'rest',textContent:'Descanso (L)'}),el('option',{value:'service',textContent:'Servicio (S)'}));st.value=t;const r=el('div',{className:'arow'},sc,el('input',{type:'date',value:d}),st,el('button',{textContent:'✕',on:{click:()=>r.remove()}}));return r}
$('admFestLoad').onclick=loadFestAdmin;$('admFestAdd').onclick=()=>$('admFest').append(festRow());$('admOvrAdd').onclick=()=>$('admOvr').append(ovrRow());
$('admFestSave').onclick=()=>{const y=String(parseInt($('admFestYear').value));if(!/^\d{4}$/.test(y))return alert('Año no válido');const fest=[],asig=Object.fromEntries(FEST_COLS.map(([k])=>[k,[]])),ovr={};
  for(const r of $('admFest').querySelectorAll('.fr')){const d=r.querySelector('input[type=date]').value;if(!d)continue;fest.push(d);r.querySelectorAll('input[type=checkbox]').forEach(c=>{if(c.checked)asig[c.dataset.k].push(d)})}
  for(const r of $('admOvr').children){const [sc,st]=r.querySelectorAll('select');const d=r.querySelector('input[type=date]').value;if(!d)continue;(ovr[sc.value]=ovr[sc.value]||{})[d]=st.value}
  if(!confirm(`¿Guardar ${fest.length} festivos de ${y}? Se aplicará al calendario de todos los usuarios.`))return;setDoc(doc(db,'festivos',y),{fest:fest.sort(),asig,ovr,updatedAt:serverTimestamp()}).then(()=>okMsg('admFestMsg','Festivos guardados ✓')).catch(fail)};
// Importes por año
const IMP_CATS=Object.keys(CATS);
function loadImpAdmin(){const y=parseInt($('admImpYear').value)||new Date().getFullYear();$('admImpYear').value=y;const I=impFor(y);$('admImpFrom').textContent=I.y===y?`Valores guardados de ${y}.`:`No hay importes de ${y}: se muestran los de ${I.y} para copiarlos.`;
  const cb=$('admImpCats');cb.replaceChildren();cb.append(el('div',{className:'arow head'},el('span',{textContent:'Categoría'}),el('span',{textContent:'Fin de semana €'}),el('span',{textContent:'Tope 100 % €'})));
  for(const k of IMP_CATS)cb.append(el('div',{className:'arow','data-k':k},el('span',{textContent:I.cats[k][0]}),el('input',{type:'number',step:'0.01',value:I.cats[k][1]}),el('input',{type:'number',step:'0.01',value:I.cats[k][2]})));
  const tb=$('admImpTramos');tb.replaceChildren();tb.append(el('div',{className:'arow head'},...['Tramo','Mín. M/T','Mín. Noche','% 91-100','% 81-90','% 70-80'].map(t=>el('span',{textContent:t}))));
  TRAMOS.forEach((t,i)=>tb.append(el('div',{className:'arow','data-i':i},el('span',{textContent:t}),...[I.min.dia[i],I.min.noche[i],I.pct['91-100'][i],I.pct['81-90'][i],I.pct['70-80'][i]].map(v=>el('input',{type:'number',value:v})))))}
$('admImpLoad').onclick=loadImpAdmin;
$('admImpSave').onclick=()=>{const y=String(parseInt($('admImpYear').value));if(!/^\d{4}$/.test(y))return alert('Año no válido');const cats={};for(const r of $('admImpCats').querySelectorAll('[data-k]')){const [a,b]=r.querySelectorAll('input');cats[r.dataset.k]=[Number(a.value),Number(b.value)]}
  const min={dia:[],noche:[]},pct={'91-100':[],'81-90':[],'70-80':[]};for(const r of $('admImpTramos').querySelectorAll('[data-i]')){const v=[...r.querySelectorAll('input')].map(x=>Number(x.value));min.dia.push(v[0]);min.noche.push(v[1]);pct['91-100'].push(v[2]);pct['81-90'].push(v[3]);pct['70-80'].push(v[4])}
  if([...min.dia,...min.noche,...Object.values(pct).flat(),...Object.values(cats).flat()].some(x=>!(x>0)))return alert('Hay valores vacíos o a cero.');
  setDoc(doc(db,'importes',y),{cats,min,pct,updatedAt:serverTimestamp()}).then(()=>okMsg('admImpMsg',`Importes ${y} guardados ✓`)).catch(fail)};
// Usuarios
$('admUsersLoad').onclick=async()=>{const box=$('admUsers');box.textContent='Cargando…';try{const [us,bl]=await Promise.all([getDocs(collection(db,'users')),getDocs(collection(db,'blocked'))]);const blk=new Set();bl.forEach(x=>blk.add(x.id));const rows=[];
    us.forEach(x=>{const d=x.data();const a=(Array.isArray(d.asignaciones)?d.asignaciones:[]).filter(z=>z&&z.c).sort((p,q)=>p.desde<q.desde?-1:1);let c=a.length?a[0].c:d.cuadrante;const tk=todayKey();for(const z of a)if(z.desde<=tk)c=z.c;rows.push({id:x.id,n:d.name||'',e:d.email||'',c,b:blk.has(x.id)})});
    rows.sort((p,q)=>(p.n||p.e).localeCompare(q.n||q.e,'es'));box.replaceChildren();const cnt={};rows.forEach(r=>{const t=r.c&&CUADRANTES[r.c]?CUADRANTES[r.c].tipo:'Sin cuadrante';cnt[t]=(cnt[t]||0)+1});
    box.append(el('p',{className:'small muted',textContent:`${rows.length} usuarios · `+Object.entries(cnt).map(([k,v])=>`${k}: ${v}`).join(' · ')}));
    for(const r of rows){const b=el('button',{textContent:r.b?'Desbloquear':'Bloquear'});b.onclick=async()=>{if(r.id===uid)return alert('No puedes bloquear tu propia cuenta.');if(!r.b&&!confirm(`¿Bloquear a ${r.n||r.e}? No podrá ver ni guardar nada hasta que lo desbloquees.`))return;try{if(r.b)await deleteDoc(doc(db,'blocked',r.id));else await setDoc(doc(db,'blocked',r.id),{email:r.e,at:serverTimestamp()});r.b=!r.b;b.textContent=r.b?'Desbloquear':'Bloquear';row.classList.toggle('blk',r.b)}catch(err){fail(err)}};
      const row=el('div',{className:'urow'+(r.b?' blk':'')},el('div',{},el('b',{textContent:r.n||'(sin nombre)'}),el('div',{className:'small muted',textContent:`${r.e} · ${r.c&&CUADRANTES[r.c]?CUADRANTES[r.c].nombre:'sin cuadrante'}`})),b);box.append(row)}}catch(err){box.textContent='No se pudieron cargar los usuarios: '+(err.code||err)}};
$('denyLogout').onclick=()=>signOut(auth);
$('adminBtn').onclick=()=>{$('settings').classList.add('hide');const p=$('adminPanel');p.classList.remove('hide');renderAdmin();p.scrollIntoView({behavior:'smooth',block:'start'})};$('adminClose').onclick=()=>$('adminPanel').classList.add('hide');

// ---------- Acceso ----------
const AUTH_ERR={'auth/invalid-email':'El correo no es válido.','auth/missing-password':'Escribe la contraseña.','auth/weak-password':'La contraseña debe tener al menos 6 caracteres.','auth/email-already-in-use':'Ese correo ya tiene cuenta: pulsa «Entrar».','auth/invalid-credential':'Correo o contraseña incorrectos.','auth/wrong-password':'Correo o contraseña incorrectos.','auth/user-not-found':'No hay ninguna cuenta con ese correo.','auth/too-many-requests':'Demasiados intentos. Espera unos minutos.','auth/network-request-failed':'Sin conexión. Inténtalo cuando tengas cobertura.','auth/popup-closed-by-user':'Se cerró la ventana de Google antes de terminar.','auth/unauthorized-domain':'Esta dirección no está autorizada en Firebase.'};
function authMsg(text,ok){const m=$('authMsg');m.textContent=text||'';m.className='authmsg'+(ok?' ok':'')}
function authErr(err){authMsg(AUTH_ERR[err&&err.code]||('Error: '+(err&&err.code||err)))}
function creds(){return[$('email').value.trim(),$('password').value]}
$('loginBtn').onclick=async()=>{authMsg('');const [e,p]=creds();try{await signInWithEmailAndPassword(auth,e,p)}catch(err){authErr(err)}};
$('signupBtn').onclick=async()=>{authMsg('');const [e,p]=creds();if(!e||!p)return authMsg('Escribe un correo y una contraseña (mínimo 6 caracteres) para crear tu cuenta.');try{await createUserWithEmailAndPassword(auth,e,p)}catch(err){authErr(err)}};
$('resetPwd').onclick=async()=>{const [e]=creds();if(!e)return authMsg('Escribe tu correo arriba y vuelve a pulsar aquí.');try{await sendPasswordResetEmail(auth,e);authMsg('Te hemos enviado un correo para cambiar la contraseña (mira también en spam).',true)}catch(err){authErr(err)}};
$('googleBtn').onclick=async()=>{authMsg('');const prov=new GoogleAuthProvider();try{await signInWithPopup(auth,prov)}catch(err){if(err&&(err.code==='auth/popup-blocked'||err.code==='auth/operation-not-supported-in-this-environment'))return signInWithRedirect(auth,prov).catch(authErr);authErr(err)}};
$('password').addEventListener('keydown',e=>{if(e.key==='Enter')$('loginBtn').click()});
$('logout').onclick=async()=>{if(confirm('¿Cerrar sesión en este dispositivo? Tus anotaciones siguen guardadas en tu cuenta.'))await signOut(auth)};

onAuthStateChanged(auth,user=>{
  if(unsubDays){unsubDays();unsubDays=null}if(unsubUser){unsubUser();unsubUser=null}
  $('loading').classList.add('hide');
  if(!user){stopConfig();uid=null;userEmail='';state.days={};state.name='';state.asig=[];state.colorPref='';state.colores={};state.tipos=[];close();$('selector').classList.add('hide');$('settings').classList.add('hide');document.body.classList.remove('needc');$('login').classList.remove('hide');$('app').classList.add('hide');return}
  uid=user.uid;userEmail=user.email||'';startConfig();$('who').textContent=userEmail;$('login').classList.add('hide');$('app').classList.remove('hide');$('password').value='';authMsg('');show();
  const uref=doc(db,'users',uid);
  unsubUser=onSnapshot(uref,s=>{const d=s.exists()?s.data():null;
    if(!d){setDoc(uref,{email:userEmail,name:'',createdAt:serverTimestamp()},{merge:true}).catch(fail);state.asig=[]}
    else{state.name=d.name||'';$('displayName').value=state.name;state.colorPref=['red','green','yellow'].includes(d.colorPref)?d.colorPref:'';$('colorPref').value=state.colorPref;state.colores=Object.fromEntries((Array.isArray(d.colores)?d.colores:[]).filter(x=>x&&HEX.test(x.c)&&typeof x.k==='string').map(x=>[x.k,x.c]));state.tipos=(Array.isArray(d.tipos)?d.tipos:[]).filter(t=>t&&/^u_[a-z0-9]+$/.test(t.id)&&HEX.test(t.color)).map(t=>({id:t.id,sigla:String(t.sigla||'').slice(0,4),nombre:String(t.nombre||'').slice(0,40),color:t.color,cuenta:!!t.cuenta,oculto:!!t.oculto}));{const pr=d.prod||{};state.prod={cat:CATS[pr.cat]?pr.cat:'policia',obj:PCT[pr.obj]?pr.obj:'91-100',venta:[0,5,10,16].includes(pr.venta)?pr.venta:0,pie:Math.max(0,Math.min(400,parseInt(pr.pie)||0))};$('pCat').value=state.prod.cat;$('pObj').value=state.prod.obj;$('pVenta').value=String(state.prod.venta);$('pPie').value=state.prod.pie||''}renderPalette();let a=Array.isArray(d.asignaciones)?d.asignaciones.filter(x=>x&&CUADRANTES[x.c]&&/^\d{4}-\d{2}-\d{2}$/.test(x.desde)):[];
      // Cuentas creadas con la versión anterior: tenían Noche 1-2 fijo.
      if(!a.length&&d.cuadrante&&CUADRANTES[d.cuadrante]){a=[{c:d.cuadrante,desde:'2000-01-01'}];setDoc(uref,{asignaciones:a},{merge:true}).catch(fail)}
      state.asig=a.sort((x,y)=>x.desde<y.desde?-1:1)}
    if(!state.asig.length&&$('selector').classList.contains('hide'))openSelector(true);show()},err=>{console.error(err);if(err&&err.code==='permission-denied')accesoDenegado()});
  unsubDays=onSnapshot(daysCol(),snap=>{const d={};snap.forEach(x=>{const v=x.data();if(!isEmpty(v))d[x.id]={status:normStatus(v.status),pref:v.pref||'auto',note:v.note||'',horas:Number(v.horas)||0,horasTipo:v.horasTipo||''}});state.days=d;show();renderOpts()},err=>{if(err&&err.code==='permission-denied')accesoDenegado();else alert('No se pudieron cargar tus anotaciones: '+(err.code||err))});
  migrateLocal();
});
if('serviceWorker'in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
