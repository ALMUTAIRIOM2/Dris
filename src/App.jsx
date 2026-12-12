import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  LayoutDashboard, ClipboardCheck, Wrench, BarChart3,
  Users as UsersIcon, Settings as SettingsIcon, Radiation, Bell, Search, LogOut,
  CheckCircle2, XCircle, AlertTriangle, Clock, Nfc, Activity, Plus,
  Calendar, ShieldCheck, X, ChevronRight, ChevronLeft, MessageSquare,
  Send, Menu, FileText, Filter, Building2, Lock, Command, ChevronsUpDown,
  ChevronUp, ChevronDown, ArrowUpRight, ArrowDownRight, MoreVertical,
  Download, History, MapPin, Timer, Battery, LayoutGrid, List, Check,
  Circle, Info, RefreshCw, CornerDownLeft, Sun, Moon, Camera, Fingerprint, ScanFace,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, AreaChart, Area,
} from "recharts";
import { api, getToken, setToken, clearToken } from "./api.js";
import Leaves, { LeaveCountdown } from "./Leaves.jsx";
import AddUser from "./AddUser.jsx";
import ChangePassword from "./ChangePassword.jsx";
import UserActions from "./UserActions.jsx";
import Notifications from "./Notifications.jsx";
import { PhotoPicker, TicketPhotoGallery } from "./TicketPhotos.jsx";
import Distribution from "./Distribution.jsx";
import Preferences from "./Preferences.jsx";
import { accentPalette, textZoom, passkeySupported, hasLocalPasskey, loginWithPasskey } from "./device.js";
import { canManageUsers, canManageTickets, canSeeAllInspections, canInspect, canUseAssets, LOCKED_PAGES } from "../shared/users.js";

/* Download equipment rows as an Excel-friendly CSV file */
function exportEquipmentCsv(rows,filename){
  const cell=v=>`"${String(v??"").replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')}"`;
  const head=["Tag","Name","Type","Model","Serial","Status","Current user","Department","Last inspection","Next PPM","Next QC","Battery %"];
  const data=[head,...rows.map(e=>[e.tag,e.name,e.kind,e.model,e.serial,e.status,e.user,e.dept,e.lastInspection,e.nextPPM,e.nextQC,e.battery])];
  const url=URL.createObjectURL(new Blob(["\uFEFF"+data.map(r=>r.map(cell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a"); a.href=url; a.download=`${filename}-${todayStr()}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),60000);
}

/* Fixed X-ray room icon (ceiling-mounted tube over patient table) */
function XrayRoom({size=24,color="currentColor",strokeWidth=1.8,...rest}){
  return <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
    <path d="M3 2.5h18"/><path d="M12 2.5v4"/><rect x="8.5" y="6.5" width="7" height="3.5" rx="1.2"/><path d="M10.5 10l-1 2.5h5l-1-2.5"/>
    <path d="M3 16.5h18"/><path d="M5 16.5v5"/><path d="M19 16.5v5"/><path d="M9.5 16.5v-1.2h5v1.2"/></svg>;
}
/* Portable X-ray unit icon (Lucide-style: cart, column, angled arm, tube head) */
function PortableXray({size=24,color="currentColor",strokeWidth=1.8,...rest}){
  return <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
    <path d="M3 19.5h10"/><path d="M4 19.5l1-6h7l1 6"/><circle cx="4.5" cy="21.3" r="1"/><circle cx="11.5" cy="21.3" r="1"/>
    <path d="M2.5 13.5h1.5"/><path d="M8.5 13.5V2.5"/><path d="M8.5 3.5l8.5 3"/>
    <rect x="15" y="6" width="6" height="3.6" rx="1.2" transform="rotate(20 18 7.8)"/><path d="M17 10.6l-0.8 2.4h3.8l-0.6-2"/></svg>;
}

/* ═══ TOKENS ═══ */
const THEME_KEY = "dris_theme";
const readDark = () => (() => { try { const t = localStorage.getItem(THEME_KEY); return t ? t === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches; } catch { return false; } })();
let DARK_MODE = readDark();
// Preferences apply live: save, then tell the app to recolour and re-render (no reload, same page).
const toggleTheme = () => { try { localStorage.setItem(THEME_KEY, DARK_MODE ? "light" : "dark"); } catch {} window.dispatchEvent(new Event("dris-prefs")); };
/* DRIS design tokens — one place for every colour (light and dark). */
const DARK = {
  paper:"#16202B", canvas:"#10171F", sunken:"#1C2834", surface2:"#1A2530", line:"#2A3846", lineStrong:"#3A4A5A",
  ink:"#E3E8ED", ink2:"#C2CCD6", muted:"#A3AFBB", faint:"#8794A1",
  rail:"#0C1D2D", railTop:"#0C1D2D", railLine:"rgba(255,255,255,.08)", tip:"#2A3846",
  blue:"#6FA8DC", blueDeep:"#8BBAE4", blue50:"#1B2F43", blue100:"#24405A",
  green:"#4CB582", green50:"#16302A", amber:"#E0A450", amber50:"#33291A",
  red:"#EC7A70", red50:"#3A1F1E", grey:"#98A4B0", grey50:"#222E3A", info:"#6FA8DC",
};
const LIGHT = {
  tip:"#202B36", paper:"#FFFFFF", canvas:"#F5F6F8", sunken:"#EEF1F4", surface2:"#F8FAFB", line:"#DCE1E6", lineStrong:"#C7D0D9",
  ink:"#202B36", ink2:"#3A4754", muted:"#526170", faint:"#606D79",
  rail:"#103451", railTop:"#103451", railLine:"rgba(255,255,255,.1)",
  blue:"#155A8A", blueDeep:"#104B74", blue50:"#EAF1F7", blue100:"#D3E2EE",
  green:"#18734C", green50:"#E8F3EE", amber:"#985500", amber50:"#FBF1E2",
  red:"#B42318", red50:"#FBEAE8", grey:"#606D79", grey50:"#EEF1F4", info:"#175C91",
};
const C = {};
let ZOOM = 1;
const STATUS = {};
// Shared type scale.
const T = { title:23, section:16, sub:15, body:14, small:13, label:13, tiny:12 };
const inputStyle = {};
function applyPrefs() {
  DARK_MODE = readDark();
  if (typeof document !== "undefined") document.documentElement.classList.toggle("dark", DARK_MODE);
  Object.assign(C, DARK_MODE ? DARK : LIGHT, accentPalette(DARK_MODE));
  ZOOM = textZoom();
  Object.assign(STATUS, {
    Available:{fg:C.green,bg:C.green50,dot:C.green}, "In Use":{fg:C.blue,bg:C.blue50,dot:C.blue},
    Reserved:{fg:C.amber,bg:C.amber50,dot:C.amber}, Maintenance:{fg:C.red,bg:C.red50,dot:C.red},
    Offline:{fg:C.grey,bg:C.grey50,dot:C.grey},
  });
  Object.assign(inputStyle, {fontFamily:sans,background:C.paper,border:`1px solid ${C.lineStrong}`,color:C.ink,borderRadius:4,
    padding:"8px 10px",minHeight:38,width:"100%",fontSize:"var(--input-fs,14px)",outline:"none",transition:"border-color .15s"});
}
// Elevation is used only for floating layers (menus, dialogs).
const E = {
  e1:"none",
  e2:"none",
  e3:"0 6px 18px rgba(16,52,81,.14), 0 1px 3px rgba(16,52,81,.08)",
  e4:"0 16px 40px rgba(16,52,81,.22), 0 2px 6px rgba(16,52,81,.08)",
};
const EASE = "cubic-bezier(.16,1,.3,1)";
const sans = "'IBM Plex Sans', system-ui, sans-serif";
const mono = "'IBM Plex Mono', ui-monospace, monospace";
const LEVEL = { Technologist:1, Supervisor:2, Manager:3, Operations:4 };
const atLeast = (u,r) => LEVEL[u.role] >= LEVEL[r];
const ROLES = ["Technologist","Supervisor","Manager","Operations"];
const greeting = () => { const h = Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Riyadh",hour:"2-digit",hourCycle:"h23"}).format(new Date())); return h<12?"Good morning":h<17?"Good afternoon":"Good evening"; };
const PORTABLE_Q = ["Is the equipment functioning properly?","Is the detector charged?","Are cleaning and disinfection supplies available?"];
const ROOM_Q = ["Is the X-Ray room functioning properly?","Is the room free from any technical issues?","Are cleaning and disinfection supplies available?"];
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const todayStr = () => new Date().toISOString().slice(0,10);
const fmtDate = (d)=>{ if(!d) return "—"; const [y,m,dd]=d.split("-"); return `${Number(dd)} ${MONTHS[Number(m)-1]} ${y}`; };
const fmtShort = (d)=>{ if(!d) return "—"; const [,m,dd]=d.split("-"); return `${Number(dd)} ${MONTHS[Number(m)-1]}`; };
const daysUntil = (d)=> Math.round((new Date(d).getTime()-new Date(todayStr()).getTime())/86400000);
const initials = (n)=> (n||"?").split(" ").map(p=>p[0]).slice(0,2).join("");

function useCountUp(target,duration=800){
  const [v,setV]=useState(0);
  useEffect(()=>{ let raf,start=null;
    const tick=(t)=>{ if(start===null)start=t; const p=Math.min(1,(t-start)/duration);
      setV(target*(1-Math.pow(1-p,3))); if(p<1)raf=requestAnimationFrame(tick); };
    raf=requestAnimationFrame(tick); return ()=>cancelAnimationFrame(raf);
  },[target,duration]); return v;
}

/* ═══ PRIMITIVES ═══ */
function Card({children,className="",style={},hover=false,...rest}){
  const [h,setH]=useState(false);
  return <div className={`rounded ${className}`}
    onMouseEnter={()=>hover&&setH(true)} onMouseLeave={()=>hover&&setH(false)}
    style={{background:C.paper,border:`1px solid ${h?C.lineStrong:C.line}`,transition:"border-color .15s",...style}} {...rest}>{children}</div>;
}
function Tag({children,tone}){
  return <span className="inline-flex items-center px-1.5 rounded-sm whitespace-nowrap"
    style={{fontFamily:mono,fontSize:12,lineHeight:"20px",fontWeight:500,
      background:tone==="blue"?C.blue50:C.surface2,color:tone==="blue"?C.blueDeep:C.ink2,
      border:`1px solid ${tone==="blue"?C.blue100:C.line}`}}>{children}</span>;
}
function StatusBadge({status}){
  const s=STATUS[status]||STATUS.Offline;
  return <span className="dris-status inline-flex items-center gap-1.5"
    style={{color:s.fg,fontSize:13,fontWeight:500,whiteSpace:"nowrap"}}>
    <span aria-hidden="true" style={{width:8,height:8,borderRadius:2,background:s.dot,flex:"none"}}/>{status}</span>;
}
function Priority({value}){
  const m={Critical:[C.red,C.red50],High:[C.amber,C.amber50],Medium:[C.blue,C.blue50],Low:[C.muted,C.grey50]};
  const [fg,bg]=m[value]||m.Low;
  return <span className="inline-flex items-center gap-1.5" style={{color:fg,fontSize:13,fontWeight:500}}><span aria-hidden="true" style={{width:3,height:12,borderRadius:1,background:fg}}/>{value}</span>;
}
function Button({children,variant="primary",size="md",icon:Icon,iconRight:IconR,disabled,onClick,className="",full}){
  const [h,setH]=useState(false);
  const sizes={xs:"px-2 gap-1",sm:"px-3 gap-1.5",md:"px-3.5 gap-2",lg:"px-4 gap-2"};
  const hts={xs:28,sm:34,md:38,lg:42};
  const fs={xs:12.5,sm:13.5,md:14,lg:15};
  const V={
    primary:{background:h?C.blueDeep:C.blue,color:DARK_MODE?"#0C1D2D":"#fff",border:`1px solid ${h?C.blueDeep:C.blue}`},
    secondary:{background:h?C.surface2:C.paper,color:C.ink,border:`1px solid ${h?C.faint:C.lineStrong}`},
    quiet:{background:h?C.sunken:"transparent",color:C.ink2,border:"1px solid transparent"},
    ghost:{background:h?C.sunken:"transparent",color:C.muted,border:"1px solid transparent"},
    danger:{background:h?"#932015":C.red,color:"#fff",border:"1px solid transparent"},
  };
  return <button onClick={disabled?undefined:onClick} disabled={disabled}
    onMouseEnter={()=>setH(true)} onMouseLeave={()=>setH(false)}
    className={`dris-btn inline-flex items-center justify-center rounded font-medium ${sizes[size]} ${full?"w-full":""} ${className}`}
    style={{...V[variant],minHeight:hts[size],fontSize:fs[size],fontFamily:sans,opacity:disabled?.5:1,cursor:disabled?"not-allowed":"pointer",
      transition:"background .15s, border-color .15s",whiteSpace:"nowrap"}}>
    {Icon&&<Icon size={size==="lg"?17:15} strokeWidth={2}/>}{children}{IconR&&<IconR size={size==="lg"?17:15} strokeWidth={2}/>}
  </button>;
}
function Tip({label,children,side="top"}){
  const [on,setOn]=useState(false);
  const pos=side==="top"?"bottom-full mb-1.5 left-1/2 -translate-x-1/2":"left-full ml-2 top-1/2 -translate-y-1/2";
  return <span className="relative inline-flex" onMouseEnter={()=>setOn(true)} onMouseLeave={()=>setOn(false)}>
    {children}
    {on&&<span className={`absolute z-50 px-2 py-1 rounded whitespace-nowrap pointer-events-none ${pos}`}
      style={{background:C.tip,color:"#fff",fontSize:11.5,fontWeight:500,boxShadow:E.e3,animation:`fadeIn .14s ${EASE}`}}>{label}</span>}
  </span>;
}
applyPrefs();
function Field({label,children,hint,required}){
  return <label className="block">
    <span className="flex items-center gap-1 mb-1.5" style={{fontSize:T.label,fontWeight:500,color:C.ink2}}>
      {label}{required&&<span style={{color:C.red}} aria-label="required">*</span>}</span>
    {children}{hint&&<span className="block mt-1.5" style={{fontSize:12.5,color:C.muted}}>{hint}</span>}
  </label>;
}
function Segmented({options,value,onChange,size="md"}){
  return <div className="dris-seg inline-flex max-w-full overflow-x-auto rounded" style={{border:`1px solid ${C.lineStrong}`,background:C.paper}}>
    {options.map(o=>{ const val=o.value??o; const label=o.label??o; const on=value===val;
      return <button key={val} onClick={()=>onChange(val)}
        aria-pressed={on}
        className={`font-medium whitespace-nowrap ${size==="sm"?"px-2.5":"px-3"}`}
        style={{minHeight:size==="sm"?30:34,fontSize:size==="sm"?12.5:13.5,background:on?C.blue50:"transparent",color:on?C.blueDeep:C.muted,
          boxShadow:on?`inset 0 -2px 0 ${C.blue}`:"none",borderRight:`1px solid ${C.line}`,transition:"background .15s"}}>
        {o.icon&&<o.icon size={14} className="inline mr-1.5 -mt-0.5"/>}{label}
        {o.count!==undefined&&<span className="ml-1.5" style={{fontVariantNumeric:"tabular-nums",opacity:.75,fontSize:12}}>{o.count}</span>}
      </button>; })}
  </div>;
}
/* Underline tabs for switching views inside a page; vertical on wide screens when asked. */
function Tabs({options,value,onChange,label,vertical=false,className=""}){
  return <div role="tablist" aria-label={label} className={`dris-tabs ${vertical?"dris-tabs-v":""} flex overflow-x-auto ${className}`}>
    {options.map(o=>{ const on=value===o.value;
      return <button key={o.value} role="tab" type="button" aria-selected={on} onClick={()=>onChange(o.value)} className="dris-tab whitespace-nowrap text-left"
        style={{minHeight:44,padding:"0 14px",fontSize:14,fontWeight:on?600:500,color:on?C.ink:C.muted}}>
        {o.label}{o.count!==undefined&&<span className="ml-1.5 tabular" style={{fontSize:12.5,fontWeight:500,color:on?C.blue:C.faint}}>{o.count}</span>}
      </button>; })}
  </div>;
}
/* Unboxed tally: figures separated by rules, sitting on the page rather than in cards. */
function Tally({children,className=""}){
  return <div className={`dris-tally grid grid-cols-2 lg:flex ${className}`} style={{borderTop:`1px solid ${C.line}`,borderBottom:`1px solid ${C.line}`}}>{children}</div>;
}
function Skeleton({w="100%",h=14,r=6,className=""}){
  return <div className={className} aria-hidden="true" style={{width:w,height:h,borderRadius:Math.min(r,3),
    background:C.sunken,animation:"pulseSoft 1.6s ease-in-out infinite"}}/>;
}
function Progress({value,tone=C.blue,height=5}){
  const v=Math.max(0,Math.min(100,value||0));
  return <div className="w-full overflow-hidden" role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} style={{height,background:C.sunken,borderRadius:2}}>
    <div className="h-full" style={{width:`${v}%`,background:tone,borderRadius:2,transition:"width .3s"}}/></div>;
}
function Sparkline({data,color=C.blue,w=68,h=24}){
  if(!data||!data.length) return null;
  const min=Math.min(...data),max=Math.max(...data),range=max-min||1;
  const pts=data.map((d,i)=>[(i/(data.length-1))*w,h-2-((d-min)/range)*(h-4)]);
  const line=pts.map(p=>p.join(",")).join(" "); const area=`${line} ${w},${h} 0,${h}`;
  const id=`sp${color.replace("#","")}`;
  return <svg width={w} height={h} style={{overflow:"visible"}}>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stopColor={color} stopOpacity=".22"/><stop offset="100%" stopColor={color} stopOpacity="0"/></linearGradient></defs>
    <polygon points={area} fill={`url(#${id})`}/>
    <polyline points={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx={pts[pts.length-1][0]} cy={pts[pts.length-1][1]} r="2.4" fill={color}/>
  </svg>;
}
function Avatar({name,size=32,tone}){
  return <div className="rounded-full flex items-center justify-center font-bold shrink-0"
    style={{width:size,height:size,background:tone||C.blue50,color:tone?"#fff":C.blueDeep,fontSize:size*0.34}}>{initials(name)}</div>;
}
function Modal({open,onClose,title,subtitle,children,footer,width="max-w-lg",icon:Icon}){
  useEffect(()=>{ if(!open) return; const h=(e)=>e.key==="Escape"&&onClose();
    window.addEventListener("keydown",h); return ()=>window.removeEventListener("keydown",h); },[open,onClose]);
  if(!open) return null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
    style={{background:"rgba(16,32,48,.55)",animation:`fadeIn .15s ease`}} onClick={onClose}>
    <div role="dialog" aria-modal="true" aria-label={title} className={`dris-dialog w-full ${width} overflow-hidden`} style={{background:C.paper,borderRadius:6,boxShadow:E.e4,animation:`fadeIn .15s ease`,zoom:ZOOM}} onClick={e=>e.stopPropagation()}>
      <div className="flex items-start gap-3 px-5 py-3.5" style={{borderBottom:`1px solid ${C.line}`,borderTop:`3px solid ${C.rail}`}}>
        {Icon&&<Icon size={18} className="shrink-0 mt-0.5" style={{color:C.blue}}/>}
        <div className="flex-1 min-w-0">
          <h3 style={{fontSize:T.section,fontWeight:600,color:C.ink}}>{title}</h3>
          {subtitle&&<p className="mt-0.5" style={{fontSize:T.small,color:C.muted}}>{subtitle}</p>}
        </div>
        <button onClick={onClose} aria-label="Close" className="dris-icon-btn rounded shrink-0" style={{color:C.muted}}><X size={18}/></button>
      </div>
      <div className="px-5 py-4 overflow-y-auto" style={{maxHeight:"min(64vh, calc(100dvh - 180px))"}}>{children}</div>
      {footer&&<div className="px-5 py-3 flex flex-wrap justify-end gap-2" style={{borderTop:`1px solid ${C.line}`,background:C.surface2}}>{footer}</div>}
    </div>
  </div>;
}
function Empty({icon:Icon,title,body,action}){
  return <div className="flex flex-col items-center justify-center py-10 px-6 text-center">
    <Icon size={22} style={{color:C.faint}} strokeWidth={1.8} aria-hidden="true"/>
    <p className="mt-3" style={{fontSize:T.body,fontWeight:600,color:C.ink}}>{title}</p>
    <p className="mt-1 max-w-sm" style={{fontSize:T.small,color:C.muted,lineHeight:1.55}}>{body}</p>
    {action&&<div className="mt-4">{action}</div>}
  </div>;
}
/* Inline notice: plain surface with a semantic left rule (info, warning, danger, neutral). */
function Note({tone="info",icon:Icon=Info,children,className=""}){
  const col={info:C.info,warning:C.amber,danger:C.red,neutral:C.muted}[tone]||C.info;
  return <div role="note" className={`flex items-start gap-3 pl-3 pr-4 py-2.5 ${className}`} style={{background:C.surface2,borderLeft:`3px solid ${col}`}}>
    <Icon size={17} className="shrink-0 mt-0.5" style={{color:col}} aria-hidden="true"/>
    <div className="min-w-0 flex-1" style={{fontSize:13.5,color:C.ink2,lineHeight:1.55}}>{children}</div></div>;
}
function PageHead({eyebrow,kicker,title,desc,action,crumbs}){
  return <div className="dris-pagehead mb-5 pb-4" style={{borderBottom:`1px solid ${C.line}`}}>
    {crumbs&&<nav aria-label="Breadcrumb" className="flex items-center gap-1.5 mb-2" style={{fontSize:T.tiny+.5,color:C.muted}}>
      {crumbs.map((c,i)=><React.Fragment key={c}>{i>0&&<ChevronRight size={12} aria-hidden="true"/>}
        <span style={{color:i===crumbs.length-1?C.ink2:C.muted}}>{c}</span></React.Fragment>)}</nav>}
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">{(kicker||eyebrow)&&<div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1" style={{fontSize:T.small,color:C.muted}}>{kicker&&<span className="inline-flex items-center gap-1.5" style={{fontWeight:500,color:C.ink2}}><Calendar size={14} aria-hidden="true" style={{color:C.blue}}/>{kicker}</span>}{kicker&&eyebrow&&<span aria-hidden="true">·</span>}{eyebrow&&<span>{eyebrow}</span>}</div>}
        <h1 style={{fontSize:T.title,fontWeight:600,color:C.ink,letterSpacing:"-.01em",lineHeight:1.25}}>{title}</h1>
        {desc&&<p className="mt-1" style={{fontSize:T.body,color:C.muted}}>{desc}</p>}</div>
      {action}
    </div>
  </div>;
}
/* Unboxed page section: title, quiet description, and a rule running to the action. */
function Section({title,desc,action,children,className="",id,rule=true}){
  return <section className={className} aria-labelledby={id}>
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2 mb-3">
      <div className="min-w-0"><h2 id={id} style={{fontSize:15,fontWeight:600,color:C.ink,lineHeight:1.3}}>{title}</h2>
        {desc&&<p style={{fontSize:13,color:C.muted}}>{desc}</p>}</div>
      {rule?<div aria-hidden="true" className="hidden sm:block flex-1 self-center" style={{height:1,background:C.line,minWidth:24}}/>:<div className="flex-1"/>}
      {action}
    </div>{children}</section>;
}
/* Register frame: a ruled table surface (navy top rule, no rounded card). */
function Register({children,className=""}){
  return <div className={`dris-register ${className}`} style={{background:C.paper,borderTop:`2px solid ${C.rail}`,borderBottom:`1px solid ${C.line}`,borderLeft:`1px solid ${C.line}`,borderRight:`1px solid ${C.line}`}}>{children}</div>;
}
function SubHead({title,desc,action}){
  return <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
    <div className="min-w-0"><h2 style={{fontSize:T.section,fontWeight:600,color:C.ink}}>{title}</h2>
      {desc&&<p className="mt-0.5" style={{fontSize:T.small,color:C.muted}}>{desc}</p>}</div>{action}
  </div>;
}
function DataTable({columns,rows,empty,dense,onRowClick}){
  const [sort,setSort]=useState({key:null,dir:"asc"});
  const sorted=useMemo(()=>{ if(!sort.key) return rows;
    const col=columns.find(c=>c.key===sort.key);
    return [...rows].sort((a,b)=>{ const av=col.sortVal?col.sortVal(a):a[sort.key]; const bv=col.sortVal?col.sortVal(b):b[sort.key];
      if(av===bv) return 0; return (av>bv?1:-1)*(sort.dir==="asc"?1:-1); });
  },[rows,sort,columns]);
  const pad=dense?"px-3 py-2":"px-4 py-2.5";
  if(!rows.length) return empty||null;
  return <div className="overflow-x-auto"><table className="w-full" style={{borderCollapse:"separate",borderSpacing:0}}>
    <thead><tr>{columns.map(c=>{ const on=sort.key===c.key;
      return <th key={c.key} className={`${pad} text-left sticky top-0 z-10`}
        scope="col" aria-sort={on?(sort.dir==="asc"?"ascending":"descending"):undefined}
        style={{background:C.surface2,borderBottom:`1px solid ${C.lineStrong}`,fontSize:12.5,fontWeight:600,color:C.ink2,
          width:c.width,whiteSpace:"nowrap",cursor:c.sortable?"pointer":"default"}}
        onClick={()=>c.sortable&&setSort({key:c.key,dir:on&&sort.dir==="asc"?"desc":"asc"})}>
        <span className="inline-flex items-center gap-1.5">{c.label}
          {c.sortable&&(on?(sort.dir==="asc"?<ChevronUp size={12} style={{color:C.blue}}/>:<ChevronDown size={12} style={{color:C.blue}}/>):<ChevronsUpDown size={12} style={{color:C.faint,opacity:.6}}/>)}</span>
      </th>; })}</tr></thead>
    <tbody>{sorted.map((r,i)=><tr key={r.id||i} onClick={()=>onRowClick&&onRowClick(r)}
      style={{cursor:onRowClick?"pointer":"default",transition:"background .12s",height:48}}
      onMouseEnter={e=>e.currentTarget.style.background=C.surface2} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
      {columns.map(c=><td key={c.key} className={pad} style={{borderBottom:`1px solid ${C.line}`,fontSize:T.body,color:C.ink,verticalAlign:"middle"}}>
        {c.render?c.render(r):r[c.key]}</td>)}
    </tr>)}</tbody>
  </table></div>;
}
function ChartTip({active,payload,label,unit="",name}){
  if(!active||!payload?.length) return null;
  return <div className="px-3 py-2 rounded" style={{background:C.tip,boxShadow:E.e3,minWidth:110}}>
    <div style={{fontSize:11,color:"rgba(255,255,255,.6)",fontFamily:mono}}>{label}</div>
    <div className="mt-0.5 flex items-baseline gap-1">
      <span style={{fontSize:17,fontWeight:700,color:"#fff",fontFamily:mono}}>{payload[0].value}</span>
      <span style={{fontSize:11.5,color:"rgba(255,255,255,.65)"}}>{unit}</span></div>
    {name&&<div style={{fontSize:11,color:"rgba(255,255,255,.5)",marginTop:2}}>{name}</div>}
  </div>;
}
function BrandMark({size=36}){
  return <div className="flex items-center justify-center shrink-0" style={{width:size,height:size,borderRadius:4,background:C.rail}}><Radiation size={Math.round(size*0.56)} color="#fff" strokeWidth={2}/></div>;
}
function Logo({size=36,light=false}){
  return <div className="rounded-xl flex items-center justify-center shrink-0"
    style={{width:size,height:size,background:light?"rgba(255,255,255,.13)":C.blue50,border:`1px solid ${light?"rgba(255,255,255,.2)":C.blue100}`}}>
    <svg width={size*.56} height={size*.56} viewBox="0 0 24 24" fill="none">
      <path d="M12 2.5 3.5 6v6.2c0 5.1 3.6 8.6 8.5 9.8 4.9-1.2 8.5-4.7 8.5-9.8V6L12 2.5Z" stroke={light?"#fff":C.blue} strokeWidth="1.7" strokeLinejoin="round"/>
      <path d="M12 8.2v7.4M8.3 11.9h7.4" stroke={light?"#fff":C.blue} strokeWidth="1.7" strokeLinecap="round"/></svg>
  </div>;
}

/* ═══ SESSION CAPSULE ═══ */
function CountRing({value,total,size=52}){
  const r=(size-5)/2,c=2*Math.PI*r; const pct=Math.max(0,Math.min(1,value/total)); const urgent=value<=15;
  return <svg width={size} height={size}>
    <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={C.sunken} strokeWidth="3.5"/>
    <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={urgent?C.red:C.blue} strokeWidth="3.5" strokeLinecap="round"
      strokeDasharray={c} strokeDashoffset={c*(1-pct)} transform={`rotate(-90 ${size/2} ${size/2})`}
      style={{transition:"stroke-dashoffset 1s linear, stroke .3s"}}/></svg>;
}
function SessionCapsule({session,equipment,onEnd}){
  const [el,setEl]=useState(0);
  useEffect(()=>{ if(!session) return; setEl(0);
    const t=setInterval(()=>setEl(e=>e+1),1000); return ()=>clearInterval(t); },[session?.equipId]);
  if(!session) return <Tip label="Tap an available asset to begin">
    <div className="hidden lg:flex items-center gap-2 px-2.5 rounded" style={{minHeight:32,border:`1px solid ${C.line}`,background:C.surface2}}>
      <Nfc size={14} style={{color:C.muted}}/><span style={{fontSize:12.5,color:C.muted,fontWeight:500}}>No active session</span></div></Tip>;
  const eq=equipment.find(e=>e.id===session.equipId);
  const mm=String(Math.floor(el/60)).padStart(2,"0"),ss=String(el%60).padStart(2,"0");
  return <div className="flex items-center gap-2.5 pl-3 pr-1.5 py-1 rounded"
    style={{background:C.rail,border:`1px solid ${C.rail}`}}>
    <span aria-hidden="true" style={{width:8,height:8,borderRadius:2,background:"#7FD1A6"}}/>
    <div className="leading-tight hidden sm:block"><div style={{fontSize:12,fontWeight:700,color:"#fff"}}>{eq?.name}</div>
      <div style={{fontSize:11,fontFamily:mono,color:"rgba(255,255,255,.75)"}}>{mm}:{ss} · {eq?.dept}</div></div>
    <button onClick={onEnd} className="px-2.5 rounded font-medium" style={{minHeight:28,background:"rgba(255,255,255,.14)",color:"#fff",fontSize:12.5}}>End</button>
  </div>;
}

/* ═══ COMMAND PALETTE ═══ */
function CommandPalette({open,onClose,equipment,tickets,onGo,onOpenEquip,nav}){
  const [q,setQ]=useState(""); const [idx,setIdx]=useState(0); const inputRef=React.useRef(null);
  useEffect(()=>{ if(open){ setQ(""); setIdx(0); setTimeout(()=>inputRef.current?.focus(),40); } },[open]);
  const items=useMemo(()=>{
    const pages=nav.map(n=>({type:"Page",label:n.label,icon:n.icon,act:()=>onGo(n.key)}));
    const eqs=equipment.map(e=>({type:"Equipment",label:e.name,sub:`${e.tag} · ${e.dept}`,icon:e.kind==="Portable"?PortableXray:XrayRoom,act:()=>onOpenEquip(e)}));
    const tks=tickets.map(t=>({type:"Ticket",label:t.problem,sub:`${t.id} · ${t.status}`,icon:Wrench,act:()=>onGo("tickets")}));
    const all=[...pages,...eqs,...tks];
    if(!q.trim()) return all.slice(0,8);
    const s=q.toLowerCase();
    return all.filter(i=>i.label.toLowerCase().includes(s)||i.sub?.toLowerCase().includes(s)).slice(0,10);
  },[q,equipment,tickets,onGo,onOpenEquip,nav]);
  useEffect(()=>{ if(!open) return;
    const h=(e)=>{ if(e.key==="Escape")onClose();
      if(e.key==="ArrowDown"){e.preventDefault();setIdx(i=>Math.min(i+1,items.length-1));}
      if(e.key==="ArrowUp"){e.preventDefault();setIdx(i=>Math.max(i-1,0));}
      if(e.key==="Enter"&&items[idx]){items[idx].act();onClose();} };
    window.addEventListener("keydown",h); return ()=>window.removeEventListener("keydown",h);
  },[open,items,idx,onClose]);
  if(!open) return null; let lastType=null;
  return <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 px-4"
    style={{background:"rgba(16,32,48,.55)",animation:`fadeIn .15s ease`}} onClick={onClose}>
    <div role="dialog" aria-modal="true" aria-label="Search" className="w-full max-w-lg overflow-hidden" style={{background:C.paper,borderRadius:6,boxShadow:E.e4}} onClick={e=>e.stopPropagation()}>
      <div className="flex items-center gap-3 px-4 py-3.5" style={{borderBottom:`1px solid ${C.line}`}}>
        <Search size={17} style={{color:C.faint}}/>
        <input ref={inputRef} value={q} onChange={e=>{setQ(e.target.value);setIdx(0);}} placeholder="Search equipment, tickets and pages"
          style={{flex:1,border:"none",outline:"none",fontSize:16,fontFamily:sans,color:C.ink,background:"transparent",boxShadow:"none"}}/>
        <kbd style={{fontFamily:mono,fontSize:10.5,color:C.faint,background:C.sunken,padding:"3px 6px",borderRadius:5,border:`1px solid ${C.line}`}}>ESC</kbd>
      </div>
      <div className="py-2 overflow-y-auto" style={{maxHeight:330}}>
        {items.length===0&&<div className="px-4 py-10 text-center">
          <p style={{fontSize:13.5,color:C.ink,fontWeight:600}}>No matches</p>
          <p className="mt-1" style={{fontSize:12.5,color:C.muted}}>Try an asset tag such as GE-03, or a ticket number.</p></div>}
        {items.map((it,i)=>{ const showHead=it.type!==lastType; lastType=it.type; const on=i===idx;
          return <React.Fragment key={i}>
            {showHead&&<div className="px-4 pt-2.5 pb-1" style={{fontSize:12,fontWeight:600,color:C.muted}}>{it.type}</div>}
            <button onMouseEnter={()=>setIdx(i)} onClick={()=>{it.act();onClose();}} className="w-full flex items-center gap-3 px-4 py-2.5 text-left"
              style={{background:on?C.blue50:"transparent",transition:`background .12s ${EASE}`}}>
              <it.icon size={16} style={{color:on?C.blue:C.faint}}/>
              <span className="flex-1 min-w-0"><span className="block truncate" style={{fontSize:13.5,fontWeight:on?600:500,color:C.ink}}>{it.label}</span>
                {it.sub&&<span className="block truncate" style={{fontSize:12,color:C.muted}}>{it.sub}</span>}</span>
              {on&&<CornerDownLeft size={13} style={{color:C.blue}}/>}
            </button></React.Fragment>; })}
      </div>
    </div>
  </div>;
}

/* ═══ NAV ═══ */
const NAV=[
  {key:"dashboard",label:"Dashboard",icon:LayoutDashboard,min:"Technologist",group:"Overview"},
  {key:"portable",label:"Portable X-Ray",icon:PortableXray,min:"Technologist",group:"Assets"},
  {key:"distribution",label:"Portable distribution",icon:MapPin,min:"Technologist",group:"Assets"},
  {key:"rooms",label:"X-Ray Rooms",icon:XrayRoom,min:"Technologist",group:"Assets"},
  {key:"inspection",label:"Daily Inspection",icon:ClipboardCheck,min:"Technologist",group:"Operations"},
  {key:"tickets",label:"Maintenance",icon:Wrench,min:"Technologist",group:"Operations"},
  {key:"leaves",label:"Leave management",icon:Calendar,min:"Technologist",group:"Operations"},
  {key:"reports",label:"Reports",icon:BarChart3,min:"Supervisor",group:"Insights"},
  {key:"users",label:"Users",icon:UsersIcon,min:"Manager",group:"Administration"},
  {key:"settings",label:"Settings",icon:SettingsIcon,min:"Technologist",group:"Administration"},
];
function Sidebar({page,setPage,user,open,setOpen,counts,collapsed,setCollapsed}){
  const items=NAV.filter(n=>n.key==="users"?canManageUsers(user):atLeast(user,n.min)); const groups=[...new Set(items.map(i=>i.group))];
  const W=collapsed?64:240;
  // Mobile drawer: lock background scroll and close with Escape while open.
  useEffect(()=>{ if(!open) return; const prev=document.body.style.overflow; document.body.style.overflow="hidden";
    const k=e=>e.key==="Escape"&&setOpen(false); window.addEventListener("keydown",k);
    return ()=>{ document.body.style.overflow=prev; window.removeEventListener("keydown",k); }; },[open,setOpen]);
  return <>
    {open&&<div className="fixed inset-0 z-30 lg:hidden" aria-hidden="true" style={{background:"rgba(16,32,48,.55)",animation:`fadeIn .15s ease`}} onClick={()=>setOpen(false)}/>}
    <aside aria-label="Main navigation" className={`dris-rail fixed lg:static inset-y-0 left-0 z-40 flex flex-col ${open?"translate-x-0":"-translate-x-full lg:translate-x-0"}`}
      style={{"--rail-w":`${W}px`,background:C.rail,borderRight:`1px solid ${C.railLine}`,transition:"transform .22s ease, width .2s ease"}}>
      <div className="flex items-center gap-2.5 px-4 shrink-0" style={{height:56,borderBottom:`1px solid ${C.railLine}`,paddingTop:"env(safe-area-inset-top)"}}>
        <div className="flex items-center justify-center shrink-0 rounded" style={{width:32,height:32,background:"rgba(255,255,255,.1)",border:"1px solid rgba(255,255,255,.16)"}}><Radiation size={18} color="#fff" strokeWidth={2}/></div>
        {!collapsed&&<div className="leading-tight min-w-0 flex-1">
          <div style={{fontSize:16,fontWeight:600,color:"#fff",letterSpacing:".04em"}}>DRIS</div>
          <div className="truncate" style={{fontSize:12,color:"rgba(255,255,255,.66)",marginTop:1}}>Radiology Management System</div></div>}
        <button type="button" onClick={()=>setOpen(false)} aria-label="Close menu" className="dris-icon-btn lg:hidden rounded -mr-2" style={{color:"rgba(255,255,255,.8)"}}><X size={20}/></button>
      </div>
      <nav className="flex-1 px-2 py-3 overflow-y-auto">
        {groups.map(g=><div key={g} className="mb-2" role="group" aria-label={g}>
          {!collapsed?<div className="px-3 pt-2 pb-1" style={{fontSize:12,fontWeight:500,color:"rgba(255,255,255,.5)"}}>{g}</div>:<div className="mx-3 my-2" style={{height:1,background:C.railLine}}/>}
          {items.filter(i=>i.group===g).map(n=>{ const active=page===n.key; const locked=LOCKED_PAGES.includes(n.key)&&!canUseAssets(user); const badge=locked?0:counts[n.key];
            const btn=<button key={n.key} onClick={()=>{if(locked)return;setPage(n.key);setOpen(false);}} disabled={locked} aria-disabled={locked} title={locked?"Locked":undefined}
              aria-current={active?"page":undefined}
              className="dris-nav-item w-full flex items-center gap-3 px-3 rounded-sm relative"
              style={{minHeight:40,background:active?"rgba(255,255,255,.1)":"transparent",color:active?"#fff":"rgba(255,255,255,.78)",opacity:locked?.5:1,cursor:locked?"not-allowed":"pointer",
                transition:"background .12s",justifyContent:collapsed?"center":"flex-start"}}
              onMouseEnter={e=>{if(!active&&!locked)e.currentTarget.style.background="rgba(255,255,255,.05)";}}
              onMouseLeave={e=>{if(!active)e.currentTarget.style.background="transparent";}}>
              {active&&<span aria-hidden="true" className="absolute left-0 top-0 bottom-0" style={{width:3,background:"#8EC2EA"}}/>}
              <n.icon size={18} strokeWidth={active?2.1:1.8}/>
              {!collapsed&&<><span className="flex-1 text-left truncate" style={{fontSize:14,fontWeight:active?500:400}}>{n.label}</span>
                {locked&&<Lock size={14} aria-label="Locked"/>}{badge>0&&<span className="tabular" aria-label={`${badge} pending`} style={{fontSize:12,fontWeight:500,color:"#fff",border:"1px solid rgba(255,255,255,.3)",borderRadius:3,padding:"0 6px",lineHeight:"18px"}}>{badge}</span>}</>}
              {collapsed&&locked&&<Lock size={10} className="absolute top-1 right-1"/>}{collapsed&&badge>0&&<span className="absolute top-1.5 right-2 w-1.5 h-1.5" style={{background:"#8EC2EA",borderRadius:1}}/>}
            </button>;
            return collapsed?<Tip key={n.key} label={n.label} side="right">{btn}</Tip>:btn; })}
        </div>)}
      </nav>
      <div className="px-2 pt-3 shrink-0" style={{borderTop:`1px solid ${C.railLine}`,paddingBottom:"calc(12px + env(safe-area-inset-bottom))"}}>
        {!collapsed&&<div className="px-2 pb-3">
          <div className="flex items-center gap-2.5 mb-2"><img src="/mngha.png" alt="MNGHA" className="shrink-0 rounded-full" style={{width:32,height:32,objectFit:"contain",background:"#fff",padding:2}}/>
            <span style={{fontSize:12,color:"rgba(255,255,255,.7)",lineHeight:1.4}}>King Abdulaziz Medical City<br/>Riyadh · MNGHA</span></div>
          <div style={{fontSize:11.5,color:"rgba(255,255,255,.5)"}}>radvision.online · v1.0</div>
          <div className="mt-2 leading-tight" style={{fontSize:11.5,color:"rgba(255,255,255,.55)"}}>Designed &amp; Developed by<div style={{fontSize:12.5,fontWeight:500,color:"rgba(255,255,255,.85)",marginTop:2}}>Omar Almutairi</div></div></div>}
        <button onClick={()=>setCollapsed(!collapsed)} aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} className="hidden lg:flex w-full items-center justify-center gap-2 rounded-sm"
          style={{height:34,border:`1px solid ${C.railLine}`,color:"rgba(255,255,255,.75)",fontSize:12.5,fontWeight:500}}>
          {collapsed?<ChevronRight size={15}/>:<><ChevronLeft size={15}/> Collapse</>}</button>
      </div>
    </aside>
  </>;
}
function Topbar({user,setUser,session,equipment,tickets,setPage,onEndSession,onMenu,page,onSearch,onLogout}){
  const [menu,setMenu]=useState(false); const [pwOpen,setPwOpen]=useState(false); const [pwDone,setPwDone]=useState(false); const nav=NAV.find(n=>n.key===page);
  return <header className="sticky top-0 z-20 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 lg:px-5 shrink-0"
    style={{minHeight:56,background:C.paper,borderBottom:`1px solid ${C.line}`,paddingTop:"env(safe-area-inset-top)"}}>
    <button className="dris-icon-btn lg:hidden rounded" onClick={onMenu} aria-label="Open menu" style={{color:C.ink}}><Menu size={20}/></button>
    <div className="min-w-0 lg:pr-4" style={{borderRight:"none"}}><div className="hidden md:block" style={{fontSize:12,color:C.muted}}>{nav?.group}</div>
      <div className="truncate" style={{fontSize:15,fontWeight:600,color:C.ink}}>{nav?.label}</div></div>
    <button onClick={onSearch} className="flex-1 max-w-md mx-auto hidden md:flex items-center gap-2.5 px-3 rounded"
      style={{height:36,background:C.surface2,border:`1px solid ${C.line}`,transition:"border-color .15s"}}
      onMouseEnter={e=>{e.currentTarget.style.borderColor=C.lineStrong;}}
      onMouseLeave={e=>{e.currentTarget.style.borderColor=C.line;}}>
      <Search size={15} style={{color:C.muted}}/><span className="flex-1 text-left" style={{fontSize:13.5,color:C.muted}}>Search…</span>
    </button>
    <div className="flex-1 md:hidden"/>
    <button onClick={onSearch} aria-label="Search" className="dris-icon-btn md:hidden rounded" style={{color:C.muted}}><Search size={19}/></button>
    <SessionCapsule session={session} equipment={equipment} onEnd={onEndSession}/>
    <button type="button" onClick={toggleTheme} aria-label={DARK_MODE?"Switch to light mode":"Switch to dark mode"} title={DARK_MODE?"Light mode":"Dark mode"} className="dris-icon-btn rounded" style={{color:C.muted}}>{DARK_MODE?<Sun size={18}/>:<Moon size={18}/>}</button>
    <Notifications user={user} equipment={equipment} tickets={tickets} onGo={setPage} colors={C}/>
    <img src="/mngha.png" alt="MNGHA" className="hidden sm:block rounded-full shrink-0 mx-1" style={{width:32,height:32,objectFit:"contain",background:"#fff",padding:2,border:`1px solid ${C.line}`}}/>
    <div className="relative">
      <button onClick={()=>setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} aria-label="Account menu" className="flex items-center gap-2 pl-1 pr-1.5 rounded" style={{minHeight:40}}
        onMouseEnter={e=>e.currentTarget.style.background=C.sunken} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
        <Avatar name={user.name} size={30}/>
        <div className="hidden sm:block text-left leading-tight"><div style={{fontSize:13.5,fontWeight:500,color:C.ink}}>{user.name.split(" ")[0]}</div>
          <div style={{fontSize:12,color:C.muted}}>{user.role}</div></div><ChevronDown size={14} style={{color:C.muted}}/>
      </button>
      {menu&&<><div className="fixed inset-0 z-30" onClick={()=>setMenu(false)}/>
        <div role="menu" className="absolute right-0 mt-1 w-64 rounded overflow-hidden z-40" style={{background:C.paper,border:`1px solid ${C.lineStrong}`,boxShadow:E.e3,animation:`fadeIn .12s ease`}}>
          <div className="flex items-center gap-3 px-4 py-3" style={{borderBottom:`1px solid ${C.line}`,background:C.surface2}}>
            <Avatar name={user.name} size={38}/><div className="min-w-0">
              <div style={{fontSize:13.5,fontWeight:700,color:C.ink}}>{user.name}</div>
              <div style={{fontSize:12,color:C.muted}}>{user.department}</div>
              {user.badge&&<div style={{fontSize:11,fontFamily:mono,color:C.faint,marginTop:1}}>Badge {user.badge}</div>}</div></div>
          <button onClick={()=>{setMenu(false);setPwDone(false);setPwOpen(true);}} role="menuitem" className="w-full flex items-center gap-2.5 px-4" style={{minHeight:44,color:C.ink,fontSize:14,fontWeight:400,borderBottom:`1px solid ${C.line}`}}>
            <SettingsIcon size={15}/> Change password</button>
          <button onClick={()=>{setMenu(false);setPage("settings");}} role="menuitem" className="w-full flex items-center gap-2.5 px-4" style={{minHeight:44,color:C.ink,fontSize:14,fontWeight:400,borderBottom:`1px solid ${C.line}`}}>
            <Fingerprint size={15}/> Display, Face ID & alerts</button>
          <button onClick={onLogout} role="menuitem" className="w-full flex items-center gap-2.5 px-4" style={{minHeight:44,color:C.red,fontSize:14,fontWeight:500}}>
            <LogOut size={15}/> Sign out</button>
        </div></>}
      {pwOpen&&<ChangePassword onClose={()=>setPwOpen(false)} onDone={()=>{setPwOpen(false);setPwDone(true);}}/>}
      {pwDone&&<div role="status" className="absolute right-0 mt-2 px-4 py-2 rounded-lg z-40" style={{background:C.paper,border:`1px solid ${C.line}`,fontSize:12.5,color:C.green,fontWeight:600,whiteSpace:"nowrap"}} onClick={()=>setPwDone(false)}>Password changed successfully.</div>}
    </div>
  </header>;
}

/* ═══ LOGIN (real auth) ═══ */



function LoginPage({onSignIn,onPasskey}){
  const [username,setUsername]=useState("");
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false); const [error,setError]=useState(null); const [forgot,setForgot]=useState(false);
  const go=async()=>{ setBusy(true); setError(null);
    try{ await onSignIn(username.trim(),password); }
    catch(e){ setError(e.message||"Sign in failed"); setBusy(false); } };
  const goFace=async()=>{ setBusy(true); setError(null);
    try{ await onPasskey(); }
    catch(e){ setError(e.status===401||!hasLocalPasskey()?"Face ID is not set up yet. Sign in with your password once, then open your profile menu → Display, Face ID & alerts → Set up on this device.":(e.message||"Sign in failed")); setBusy(false); } };
  return <div className="min-h-screen flex flex-col lg:flex-row" style={{background:C.canvas,fontFamily:sans}}>
    <div className="lg:hidden relative overflow-hidden px-6 pt-10 pb-32 sm:px-10 sm:pt-14 sm:pb-44"
      style={{backgroundImage:`linear-gradient(180deg, rgba(4,31,59,0.94) 0%, rgba(4,31,59,0.8) 50%, rgba(4,31,59,0.15) 100%), url(/hospital.jpg)`,backgroundSize:"cover",backgroundPosition:"62% 80%"}}>
      <div className="flex items-center gap-3"><img src="/logo.png" alt="RadVision" style={{height:44,objectFit:"contain"}}/>
        <div><div style={{fontFamily:mono,fontSize:18,fontWeight:700,color:"#fff",letterSpacing:".04em"}}>RadVision</div>
          <div style={{fontSize:10.5,color:"rgba(255,255,255,.6)",letterSpacing:".12em",textTransform:"uppercase"}}>Inspect · Track · Improve</div></div></div>
      <h1 className="mt-6" style={{fontSize:26,fontWeight:700,color:"#fff",lineHeight:1.18,letterSpacing:"-.02em"}}>Every machine accounted for, every shift.</h1>
      <p className="mt-2" style={{fontSize:13,color:"rgba(255,255,255,.68)",lineHeight:1.55}}>Daily inspections, maintenance escalation and staff vacation planning across MNGHA facilities.</p>
    </div>
    <div className="hidden lg:flex flex-col justify-between w-1/2 p-14 relative overflow-hidden"
      style={{backgroundImage:`linear-gradient(150deg, rgba(7,47,85,0.92) 0%, rgba(3,50,95,0.88) 55%, rgba(4,31,59,0.96) 100%), url(/hospital.jpg)`,
        backgroundSize:"cover",backgroundPosition:"center"}}>
      <div className="absolute rounded-full" style={{width:500,height:500,right:-180,top:-180,background:"radial-gradient(circle, rgba(95,168,245,.12), transparent 70%)"}}/>
      <div className="relative" style={{animation:`fadeRise .6s ${EASE} both`}}>
<div className="flex items-center gap-3">
  <img src="/logo.png" alt="RadVision" style={{height:70,objectFit:"contain"}}/>
  <div>
    <div style={{fontFamily:mono,fontSize:22,fontWeight:700,color:"#fff",letterSpacing:".04em"}}>RadVision</div>
    <div style={{fontSize:12,color:"rgba(255,255,255,.6)",letterSpacing:".12em",textTransform:"uppercase"}}>Inspect · Track · Improve</div>
  </div>
</div>



      </div>
      <div className="relative" style={{animation:`fadeRise .7s ${EASE} .1s both`}}>
        <div style={{fontFamily:mono,fontSize:11,fontWeight:600,color:"rgba(255,255,255,.45)",letterSpacing:".16em",textTransform:"uppercase",marginBottom:20}}>Smart Radiology Inspection &amp; Asset Management Platform</div>
        <h1 style={{fontSize:40,fontWeight:700,color:"#fff",lineHeight:1.14,letterSpacing:"-.028em"}}>Every machine<br/>accounted for,<br/>every shift.</h1>
        <p className="mt-5 max-w-md" style={{fontSize:15,color:"rgba(255,255,255,.68)",lineHeight:1.65}}>
          Daily inspections, maintenance escalation and staff vacation planning across MNGHA facilities.</p>
        <div className="flex gap-8 mt-10 pt-8" style={{borderTop:"1px solid rgba(255,255,255,.12)"}}>
          {[["16","Assets tracked"],["94%","Inspection rate"],["3","Open tickets"]].map(([v,l])=>
            <div key={l}><div style={{fontFamily:mono,fontSize:26,fontWeight:700,color:"#fff"}}>{v}</div>
              <div style={{fontSize:11.5,color:"rgba(255,255,255,.5)",marginTop:2}}>{l}</div></div>)}
        </div>
      </div>
      <div className="relative flex items-center gap-3">
        <img src="/mngha.png" alt="MNGHA" style={{height:34,objectFit:"contain",opacity:.55}}/>
        <div style={{fontSize:11.5,color:"rgba(255,255,255,.38)"}}>Ministry of National Guard Health Affairs</div>
      </div>
    </div>
  <div className="flex-1 flex items-start lg:items-center justify-center p-6 pt-10 lg:pt-6">



      <div className="w-full max-w-sm" style={{animation:`fadeRise .6s ${EASE} both`}}>
        <img src="/logo-light.png" alt="RadVision" style={{height:90,objectFit:"contain",mixBlendMode:"multiply"}}/>


        <h2 style={{fontSize:25,fontWeight:700,color:C.ink,letterSpacing:"-.022em"}}>Sign in</h2>
        <p className="mt-2 mb-8" style={{fontSize:13.5,color:C.muted,lineHeight:1.6}}>Smart Radiology Inspection &amp; Asset Management Platform</p>
        <div className="space-y-4">
          <Field label="Username"><input aria-label="Username" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()} style={inputStyle}/></Field>
          <Field label="Password"><input aria-label="Password" autoComplete="current-password" type="password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()} style={inputStyle}/></Field>
          {error&&<div className="flex items-center gap-2 p-3 rounded-lg" style={{background:C.red50,border:`1px solid #F5C6C0`}}>
            <XCircle size={15} style={{color:C.red}}/><span style={{fontSize:12.5,color:"#8A1C13"}}>{error}</span></div>}
          <Button size="lg" full onClick={go} disabled={busy} icon={busy?RefreshCw:undefined}>{busy?"Signing in…":"Sign in"}</Button>
          {passkeySupported()&&<Button size="lg" full variant="secondary" onClick={goFace} disabled={busy} icon={ScanFace}>Sign in with Face ID</Button>}
          <div className="flex items-center justify-between pt-1">
            <button type="button" onClick={()=>setForgot(f=>!f)} aria-expanded={forgot} style={{fontSize:13,color:C.blue,fontWeight:600}}>Forgot password</button>
            <span className="flex items-center gap-1.5" style={{fontSize:11.5,color:C.faint}}><Lock size={11}/> SSO enabled</span></div>
          {forgot&&<div role="status" className="rounded-lg px-3.5 py-3" style={{background:C.blue50,border:`1px solid ${C.line}`,fontSize:12.5,color:C.ink,lineHeight:1.5}}>Contact your supervisor or the system administrator to reset your password. After signing in, you can change it anytime from your profile menu.</div>}
        </div>
        <div className="mt-10 pt-5 flex items-center gap-3" style={{borderTop:`1px solid ${C.line}`}}>
          <img src="/mngha.png" alt="MNGHA" style={{height:28,objectFit:"contain",opacity:.45}}/>
          <span style={{fontSize:11,color:C.faint}}>Ministry of National Guard Health Affairs</span>
        </div>
        <div className="mt-4 text-center" style={{fontSize:10.5,color:C.faint}}>© {new Date().getFullYear()} DRIS · Designed &amp; Developed by <b style={{color:C.muted}}>Omar Almutairi</b></div>
      </div>
    </div>
  </div>;
}

/* ═══ STAT CARD ═══ */


/* ═══ STAT CARD ═══ */
/* Metric strip: one shared surface divided into cells (replaces separate floating KPI cards). */
function Metrics({children,className="",cols="grid-cols-2 lg:grid-cols-4"}){
  return <div className={`dris-metrics grid ${cols} ${className}`} style={{background:C.line,border:`1px solid ${C.line}`,gap:1}}>{children}</div>;
}
/* Metric groups sit side by side with uneven widths; each group is its own ruled block. */
function MetricBand({groups,loading,className=""}){
  return <div className={`flex flex-col lg:flex-row gap-3 ${className}`}>
    {groups.map((g,gi)=><div key={gi} className="dris-band-group grid min-w-0" style={{"--n":g.length,flex:`${g.length} 1 0%`,background:C.line,gap:1,border:`1px solid ${C.line}`}}>
      {g.map(c=><StatCard key={c.label} {...c} loading={loading}/>)}</div>)}
  </div>;
}
function StatCard({label,value,suffix="",tone=C.ink,spark,trend,sub,delay=0,loading}){
  // tone marks meaning with a small square next to the label; the number itself stays neutral.
  if(loading) return <div className="dris-stat px-4 py-3.5"><Skeleton w="52%" h={11}/><Skeleton w="38%" h={24} className="mt-2.5"/><Skeleton w="70%" h={10} className="mt-2.5"/></div>;
  const up=trend>0; const marked=tone&&tone!==C.ink;
  return <div className="dris-stat px-4 py-3.5 min-w-0">
    <div className="flex items-center gap-1.5 truncate" style={{fontSize:T.small,fontWeight:500,color:C.ink2}}>
      {marked&&<span aria-hidden="true" style={{width:8,height:8,borderRadius:2,background:tone,flex:"none"}}/>}{label}</div>
    <div className="flex items-end justify-between mt-1.5 gap-2">
      <div className="flex items-baseline gap-0.5 tabular">
        <span style={{fontSize:26,fontWeight:600,color:C.ink,lineHeight:1.1}}>{Math.round(value||0)}</span>
        {suffix&&<span style={{fontSize:15,fontWeight:500,color:C.muted}}>{suffix}</span>}</div>
      {spark&&<Sparkline data={spark} color={tone}/>}</div>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1.5" style={{fontSize:12.5}}>
      {sub&&<span style={{color:C.muted}}>{sub}</span>}
      {trend!==undefined&&trend!==0&&<span className="inline-flex items-center gap-0.5 tabular" style={{color:up?C.green:C.red,fontWeight:500}}>
        {up?<ArrowUpRight size={12}/>:<ArrowDownRight size={12}/>}{Math.abs(trend)}%</span>}</div>
  </div>;
}

/* ═══ EQUIPMENT CARD ═══ */
function EquipmentCard({eq,onOpen,onStart,canStart,delay=0}){
  const s=STATUS[eq.status]; const ppmDays=eq.nextPPM?daysUntil(eq.nextPPM):999; const ok=eq.lastInspection===todayStr();
  const lowBat=eq.battery!==null&&eq.battery<25;
  return <Card hover className="overflow-hidden" style={{borderLeft:`3px solid ${s.dot}`}}>
    <div className="p-4">
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-start gap-2.5 min-w-0">
          {eq.kind==="Portable"?<PortableXray size={20} className="shrink-0 mt-0.5" style={{color:C.muted}}/>:<XrayRoom size={20} className="shrink-0 mt-0.5" style={{color:C.muted}}/>}
          <div className="min-w-0"><div className="truncate" style={{fontSize:15,fontWeight:600,color:C.ink}}>{eq.name}</div>
            <div className="flex items-center gap-1.5 mt-1"><Tag>{eq.tag}</Tag><span className="truncate" style={{fontSize:12.5,color:C.muted}}>{eq.model}</span></div></div></div>
        <StatusBadge status={eq.status}/></div>
      <dl className="grid mb-3" style={{gridTemplateColumns:"auto 1fr",columnGap:14,rowGap:6,fontSize:13.5}}>
        {[["Location",eq.dept,C.ink],["Operator",eq.user||"Unassigned",eq.user?C.ink:C.muted]].map(([k,v,col])=>
          <React.Fragment key={k}><dt style={{color:C.muted}}>{k}</dt><dd className="truncate" style={{color:col}}>{v}</dd></React.Fragment>)}
        <dt style={{color:C.muted}}>Checked</dt>
        <dd className="flex items-center gap-1.5" style={{color:ok?C.green:C.amber,fontWeight:500}}>
            {ok?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>}{ok?"Today":fmtShort(eq.lastInspection)}</dd>
        <dt style={{color:C.muted}}>Next PPM</dt>
        <dd className="tabular" style={{color:ppmDays<=7?C.amber:C.ink}}>{fmtShort(eq.nextPPM)}{ppmDays<=14&&ppmDays>=0&&<span style={{color:C.muted}}> · {ppmDays}d</span>}</dd>
      </dl>
      {eq.battery!==null&&<div className="mb-3.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="flex items-center gap-1.5" style={{fontSize:13,color:C.muted}}><Battery size={14}/> Detector charge</span>
          <span className="tabular" style={{fontSize:13,fontWeight:600,color:lowBat?C.red:C.ink}}>{eq.battery}%</span></div>
        <Progress value={eq.battery} tone={lowBat?C.red:eq.battery<50?C.amber:C.green} height={4}/></div>}
      <div className="flex gap-2 pt-3" style={{borderTop:`1px solid ${C.line}`}}>
        <Button variant="secondary" size="sm" className="flex-1" onClick={()=>onOpen(eq)}>Details</Button>
        {!onStart?null:eq.status==="Available"?<Tip label={canStart?"Tap NFC to begin":"End your active session first"}>
          <Button size="sm" icon={Nfc} disabled={!canStart} onClick={()=>onStart(eq)}>Start</Button></Tip>
          :<Button variant="quiet" size="sm" disabled>Unavailable</Button>}</div>
    </div>
  </Card>;
}

/* ═══ ACTIVITY FEED ═══ */
function ActivityFeed({items,loading}){
  const icons={inspection:ClipboardCheck,session:Nfc,ticket:Wrench,qc:ShieldCheck,biomed:Activity};
  const colors={inspection:C.green,session:C.blue,ticket:C.amber,qc:C.blue,biomed:C.muted};
  const bgs={inspection:C.green50,session:C.blue50,ticket:C.amber50,qc:C.blue50,biomed:C.grey50};
  return <Section rule={false} title="Activity" desc="Live department feed">
    {loading?<div className="space-y-4">{[0,1,2,3].map(i=><div key={i} className="flex gap-3">
      <Skeleton w={28} h={28} r={14}/><div className="flex-1"><Skeleton w="88%" h={11}/><Skeleton w="30%" h={9} className="mt-1.5"/></div></div>)}</div>
    :items.length===0?<Empty icon={Activity} title="No activity yet" body="Actions across the department will appear here."/>
    :<div>{items.slice(0,6).map((a,i)=>{ const Icon=icons[a.type]||Activity; const last=i===Math.min(items.length,6)-1;
      return <div key={a.id} className="flex gap-3 py-2.5" style={{borderTop:i?`1px solid ${C.line}`:"none"}}>
        <Icon size={16} className="shrink-0 mt-0.5" style={{color:colors[a.type]||C.muted}} strokeWidth={1.9} aria-hidden="true"/>
        <div className="min-w-0"><p style={{fontSize:13.5,color:C.ink2,lineHeight:1.5}}>
          <span style={{fontWeight:600,color:C.ink}}>{a.who}</span> {a.what}</p>
          <span className="tabular" style={{fontSize:12.5,color:C.muted}}>{a.at}</span></div>
      </div>; })}</div>}
  </Section>;
}

const COMPLIANCE=[{week:"W22",pct:88},{week:"W23",pct:91},{week:"W24",pct:87},{week:"W25",pct:94},{week:"W26",pct:96},{week:"W27",pct:93},{week:"W28",pct:97},{week:"W29",pct:94}];
const UTILISATION=[{name:"GE-02",hours:31},{name:"GE-03",hours:27},{name:"GE-05",hours:19},{name:"GE-06",hours:34},{name:"GE-08",hours:22},{name:"RM-01",hours:41},{name:"RM-02",hours:38},{name:"RM-05",hours:33}];
const DOWNTIME=[{month:"Feb",hours:41},{month:"Mar",hours:28},{month:"Apr",hours:52},{month:"May",hours:34},{month:"Jun",hours:22},{month:"Jul",hours:47}];

/* Equipment register: shared table columns (status and inspection kept separate). */
const wideScreen=()=>typeof window!=="undefined"&&window.matchMedia("(min-width: 768px)").matches;
function InspectionCell({date}){ const ok=date===todayStr();
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap" style={{color:ok?C.green:C.amber,fontWeight:500,fontSize:13.5}}>
    {ok?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>}{ok?"Today":fmtShort(date)}</span>; }
/* Same actions and gating as EquipmentCard: Details always; Start only when onStart is given (canInspect), disabled while a session is active. */
function RegisterActions({eq,onOpen,onStart,canStart}){
  return <div className="flex items-center justify-end gap-2" onClick={e=>e.stopPropagation()}>
    <Button variant="secondary" size="xs" onClick={()=>onOpen(eq)}>Details</Button>
    {!onStart?null:eq.status==="Available"?<Tip label={canStart?"Tap NFC to begin":"End your active session first"}>
      <Button size="xs" icon={Nfc} disabled={!canStart} onClick={()=>onStart(eq)}>Start</Button></Tip>
      :<Button variant="quiet" size="xs" disabled>Unavailable</Button>}</div>;
}
const registerColumns=({withOperator=true,withPPM=true,actions=null}={})=>[
  {key:"tag",label:"Asset ID",sortable:true,width:96,render:r=><Tag>{r.tag}</Tag>},
  {key:"name",label:"Equipment",sortable:true,render:r=><div className="flex items-center gap-2.5 min-w-0">
    {r.kind==="Portable"?<PortableXray size={17} className="shrink-0" style={{color:C.muted}}/>:<XrayRoom size={17} className="shrink-0" style={{color:C.muted}}/>}
    <div className="min-w-0"><div style={{fontWeight:500}}>{r.name}</div><div style={{fontSize:12.5,color:C.muted}}>{r.model}</div></div></div>},
  {key:"dept",label:"Location",sortable:true,render:r=><span style={{color:C.ink2}}>{r.dept}</span>},
  ...(withOperator?[{key:"user",label:"Operator",sortable:true,render:r=>r.user?<span>{r.user}</span>:<span style={{color:C.muted}}>Unassigned</span>}]:[]),
  {key:"status",label:"Status",sortable:true,render:r=><StatusBadge status={r.status}/>},
  {key:"lastInspection",label:"Checked",sortable:true,render:r=><InspectionCell date={r.lastInspection}/>},
  ...(withPPM?[{key:"nextPPM",label:"Next PPM",sortable:true,render:r=>{const d=r.nextPPM?daysUntil(r.nextPPM):999;return <span className="tabular whitespace-nowrap" style={{color:d<=7?C.amber:C.ink2}}>{fmtShort(r.nextPPM)}{d<=14&&d>=0&&<span style={{color:C.muted}}> · {d}d</span>}</span>;}}]:[]),
  ...(actions?[{key:"act",label:<span className="sr-only">Actions</span>,render:r=><RegisterActions eq={r} {...actions}/>}]:[]),
];

/* ═══ DASHBOARD ═══ */
function Dashboard({equipment,tickets,activity,user,session,onOpen,onStart,loading,setPage}){
  const [view,setView]=useState("grid");
  const s=useMemo(()=>{ const by=st=>equipment.filter(e=>e.status===st).length;
    return {total:equipment.length,available:by("Available"),inUse:by("In Use"),maintenance:by("Maintenance"),
      pending:equipment.filter(e=>e.lastInspection!==todayStr()).length,open:tickets.filter(t=>t.status!=="Closed").length,
      ppm:equipment.filter(e=>e.nextPPM&&daysUntil(e.nextPPM)<=14&&daysUntil(e.nextPPM)>=0).length,
      qc:equipment.filter(e=>e.nextQC&&daysUntil(e.nextQC)<=14&&daysUntil(e.nextQC)>=0).length};
  },[equipment,tickets]);
  const attention=equipment.filter(e=>e.status==="Maintenance"||e.lastInspection!==todayStr());
  const compliance=equipment.length?Math.round(((equipment.length-s.pending)/equipment.length)*100):0;
  const cards=[
    {label:"Total assets",value:s.total,tone:C.ink,sub:"Registered"},
    {label:"Available",value:s.available,tone:C.green,trend:12,sub:"Ready now"},
    {label:"In use",value:s.inUse,tone:C.blue,trend:-8,sub:"Active"},
    {label:"Maintenance",value:s.maintenance,tone:C.red,trend:4,sub:"Out of service"},
    {label:"Pending checks",value:s.pending,tone:C.amber,trend:-22,sub:"Due today"},
    {label:"Open tickets",value:s.open,tone:C.amber,sub:"Unresolved"},
    {label:"Upcoming PPM",value:s.ppm,tone:C.ink,sub:"Next 14 days"},
    {label:"Upcoming QC",value:s.qc,tone:C.ink,sub:"Next 14 days"},
  ];
  const faults=tickets.filter(t=>t.status!=="Closed").length;
  const byLabel=Object.fromEntries(cards.map(c=>[c.label,c]));
  const groups=[["Total assets","Available","In use","Maintenance"],["Pending checks","Open tickets"],["Upcoming PPM","Upcoming QC"]].map(g=>g.map(l=>byLabel[l]));
  return <div>
    <PageHead kicker={new Date().toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Riyadh"})} title={`${greeting()}, ${user.name.split(" ")[0]}`}
      desc={s.pending>0?`${s.pending} ${s.pending===1?"asset needs":"assets need"} a daily inspection before use.`:"Every asset has been inspected for this shift."}
      action={<div className="flex items-center gap-2"><Button variant="secondary" size="sm" icon={Download} disabled={loading} onClick={()=>window.print()}>Export</Button>
        {canInspect(user)&&<Button size="sm" icon={ClipboardCheck} onClick={()=>setPage("inspection")}>Start inspection</Button>}</div>}/>

    {/* Shift readiness: one ruled line across the page, read left to right. */}
    <section aria-labelledby="dash-ready" className="dris-ready flex flex-wrap items-center gap-x-6 gap-y-3 pb-4 mb-4" style={{borderBottom:`1px solid ${C.line}`}}>
      <div className="min-w-[150px]"><h2 id="dash-ready" style={{fontSize:15,fontWeight:600,color:C.ink}}>Shift readiness</h2>
        <p style={{fontSize:13,color:C.muted}}>Inspection completion</p></div>
      <div className="flex items-baseline gap-2.5 tabular"><span style={{fontSize:28,fontWeight:600,color:C.ink,lineHeight:1}}>{loading?0:compliance}%</span>
        <span style={{fontSize:13.5,color:C.muted}}>{equipment.length-s.pending} of {equipment.length} assets</span></div>
      <div className="flex-1 min-w-[160px]"><Progress value={loading?0:compliance} tone={compliance>=90?C.green:C.amber} height={8}/></div>
      <dl className="flex items-stretch">
        {[["Passed",equipment.length-s.pending,C.green],["Pending",s.pending,C.amber],["Faults",faults,C.red]].map(([l,v,col],i)=>
          <div key={l} className="flex flex-col-reverse px-4 first:pl-0" style={{borderLeft:i?`1px solid ${C.line}`:"none"}}>
            <dt className="flex items-center gap-1.5" style={{fontSize:12.5,color:C.muted}}><span aria-hidden="true" style={{width:7,height:7,background:col}}/>{l}</dt>
            <dd className="tabular" style={{fontSize:18,fontWeight:600,color:C.ink,lineHeight:1.2}}>{v}</dd></div>)}</dl>
    </section>

    <MetricBand className="mb-4" loading={loading} groups={groups}/>

    {!loading&&attention.length>0&&<div role="status" className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2 pl-3 pr-2 py-2" style={{background:C.amber50,borderLeft:`4px solid ${C.amber}`}}>
        <AlertTriangle size={17} className="shrink-0" style={{color:C.amber}} aria-hidden="true"/>
        <p className="flex-1 min-w-[200px]" style={{fontSize:13.5,color:C.ink2}}><strong style={{fontWeight:600,color:C.ink}}>Needs attention before the next shift</strong>
          <span className="hidden sm:inline" aria-hidden="true" style={{color:C.faint}}> — </span><br className="sm:hidden"/>{attention.slice(0,4).map(e=>e.name).join(", ")}{attention.length>4?` and ${attention.length-4} more`:""}.</p>
        <Button variant="secondary" size="sm" iconRight={ChevronRight} onClick={()=>setPage("inspection")}>Review</Button></div>}

    <div className="grid xl:grid-cols-[minmax(0,1fr)_300px] gap-x-8 gap-y-8">
      <Section id="dash-register" className="min-w-0" title="Equipment register" desc="Live status across portable and fixed assets"
        action={<Segmented size="sm" value={view} onChange={setView} options={[{value:"list",label:"List",icon:List},{value:"grid",label:"Grid",icon:LayoutGrid}]}/>}>
        {loading?<div className="grid sm:grid-cols-2 gap-3">{[0,1,2,3].map(i=><Card key={i} className="p-4">
          <Skeleton w="60%" h={15}/><Skeleton w="40%" h={11} className="mt-2"/><Skeleton h={9} className="mt-4"/><Skeleton h={9} className="mt-2"/><Skeleton h={30} r={4} className="mt-4"/></Card>)}</div>
        :view==="grid"?<div className="grid sm:grid-cols-2 2xl:grid-cols-3 gap-3">{equipment.slice(0,6).map((eq,i)=><EquipmentCard key={eq.id} eq={eq} onOpen={onOpen} onStart={onStart} canStart={!session} delay={i*45}/>)}</div>
        :<Register><DataTable dense onRowClick={onOpen} rows={equipment} columns={[
          {key:"tag",label:"Asset ID",sortable:true,width:96,render:r=><Tag>{r.tag}</Tag>},
          {key:"name",label:"Asset",sortable:true,render:r=><span style={{fontWeight:500}}>{r.name}</span>},
          {key:"status",label:"Status",sortable:true,render:r=><StatusBadge status={r.status}/>},
          {key:"dept",label:"Location",sortable:true,render:r=><span style={{color:C.ink2}}>{r.dept}</span>},
          {key:"lastInspection",label:"Checked",sortable:true,render:r=><InspectionCell date={r.lastInspection}/>},
        ]}/></Register>}
      </Section>
      <aside className="dris-aside space-y-7 xl:pl-8 min-w-0" style={{borderLeft:"none"}} aria-label="Department summary">
        <LeaveCountdown user={user}/>
        <ActivityFeed items={activity} loading={loading}/>
        <Section rule={false} title="Compliance trend" desc="Last 8 weeks">
          <div style={{height:150}}><ResponsiveContainer width="100%" height="100%">
            <AreaChart data={COMPLIANCE} margin={{top:4,right:14,left:-26,bottom:0}}>
              <CartesianGrid stroke={C.line} vertical={false}/>
              <XAxis dataKey="week" interval={0} tick={{fontSize:11,fill:C.muted}} axisLine={{stroke:C.lineStrong}} tickLine={false}/>
              <YAxis domain={[80,100]} ticks={[80,85,90,95,100]} interval={0} tick={{fontSize:11,fill:C.muted}} axisLine={false} tickLine={false}/>
              <Tooltip content={<ChartTip unit="%" name="Inspection compliance"/>} cursor={{stroke:C.lineStrong}}/>
              <Area type="linear" dataKey="pct" stroke={C.blue} strokeWidth={1.8} fill={C.blue50} isAnimationActive={false}/>
            </AreaChart></ResponsiveContainer></div></Section>
      </aside>
    </div>
  </div>;
}

/* ═══ EQUIPMENT PAGE ═══ */
function EquipmentPage({kind,equipment,session,onOpen,onStart,loading}){
  const [filter,setFilter]=useState("All"); const [view,setView]=useState(()=>wideScreen()?"list":"grid"); const [q,setQ]=useState("");
  const list=equipment.filter(e=>e.kind===kind);
  let shown=filter==="All"?list:list.filter(e=>e.status===filter);
  if(q.trim()){ const s=q.toLowerCase(); shown=shown.filter(e=>e.name.toLowerCase().includes(s)||e.tag.toLowerCase().includes(s)||e.dept.toLowerCase().includes(s)); }
  const opts=["All","Available","In Use","Reserved","Maintenance","Offline"].map(f=>({value:f,label:f,count:f==="All"?list.length:list.filter(e=>e.status===f).length})).filter(o=>o.count>0||o.value==="All");
  return <div>
    <PageHead crumbs={["Assets",kind==="Portable"?"Portable X-Ray":"X-Ray Rooms"]}
      eyebrow={kind==="Portable"?"Mobile fleet":"Fixed installations"} title={kind==="Portable"?"Portable X-Ray machines":"X-Ray rooms"}
      desc={`${list.length} registered assets · ${list.filter(e=>e.status==="Available").length} available now`}
      action={<Button variant="secondary" size="sm" icon={Download} disabled={loading} onClick={()=>window.print()}>Export register</Button>}/>
    <div className="dris-toolbar flex flex-wrap items-center gap-2 mb-3">
      <label className="relative flex-1 min-w-[200px]" style={{maxWidth:320}}><span className="sr-only">Filter equipment</span><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{color:C.muted}}/>
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Filter by name, tag or ward" style={{...inputStyle,paddingLeft:34}}/></label>
      <div className="overflow-x-auto max-w-full"><Segmented options={opts} value={filter} onChange={setFilter} size="sm"/></div>
      <div className="ml-auto"><Segmented size="sm" value={view} onChange={setView} options={[{value:"list",label:"List",icon:List},{value:"grid",label:"Grid",icon:LayoutGrid}]}/></div>
    </div>
    {loading?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{[0,1,2,3,4,5].map(i=><Card key={i} className="p-4">
      <Skeleton w="55%" h={15}/><Skeleton w="35%" h={11} className="mt-2"/><Skeleton h={9} className="mt-4"/><Skeleton h={9} className="mt-2"/><Skeleton h={30} r={4} className="mt-4"/></Card>)}</div>
    :shown.length===0?<Card><Empty icon={Filter} title="Nothing matches these filters"
      body={`No ${kind.toLowerCase()} assets match your current search and status filter.`}
      action={<Button variant="secondary" size="sm" onClick={()=>{setFilter("All");setQ("");}}>Clear filters</Button>}/></Card>
    :view==="grid"?<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{shown.map((eq,i)=><EquipmentCard key={eq.id} eq={eq} onOpen={onOpen} onStart={onStart} canStart={!session} delay={i*40}/>)}</div>
    :<Register><DataTable onRowClick={onOpen} rows={shown} columns={registerColumns({actions:{onOpen,onStart,canStart:!session}})}/></Register>}
  </div>;
}

/* ═══ INSPECTION PAGE (Part 2 fix surfaced) ═══ */
function InspectionPage({equipment,inspections,user,onInspect,loading}){
  const [tab,setTab]=useState("due");
  const due=equipment.filter(e=>e.lastInspection!==todayStr()&&e.status!=="Offline");
  const done=equipment.filter(e=>e.lastInspection===todayStr());
  const flagged=inspections.filter(i=>i.flagged);
  const pct=equipment.length?Math.round((done.length/equipment.length)*100):0;
  const canSeeAll=canSeeAllInspections(user);
  return <div>
    <PageHead crumbs={["Operations","Daily Inspection"]} eyebrow="Shift readiness" title="Daily inspection"
      desc="Every asset requires a three-point check before clinical use."
      action={onInspect&&due.length>0&&<Button size="sm" icon={ClipboardCheck} onClick={()=>onInspect(due[0])}>Inspect next asset</Button>}/>

    {/* PART 2 FIX — visible role scope banner */}
    <Note className="mb-5" tone={canSeeAll?"info":"neutral"} icon={canSeeAll?ShieldCheck:Info}>
          {canSeeAll
            ? <>As a <strong>{user.role}</strong> you can see reports from <strong>every technologist</strong> in the department.</>
            : <>As a <strong>Technologist</strong> you see the reports you submitted. Supervisors can see all reports.</>}
    </Note>

    <Tally className="mb-6">
      <StatCard label="Due today" value={due.length} tone={C.amber} sub="Not yet checked" loading={loading} delay={0}/>
      <StatCard label="Completed" value={done.length} tone={C.green} sub="Signed off" trend={18} loading={loading} delay={45}/>
      <StatCard label="Reported faults" value={flagged.length} tone={C.red} sub="Awaiting review" loading={loading} delay={90}/>
      <StatCard label="Compliance" value={pct} suffix="%" tone={pct>=90?C.green:C.amber} sub="This shift" loading={loading} delay={135}/>
    </Tally>
    <Tabs className="mb-0" label="Inspection lists" value={tab} onChange={setTab} options={[
      {value:"due",label:"Due",count:due.length},{value:"done",label:"Completed",count:done.length},
      {value:"flagged",label:"Reported faults",count:flagged.length}]}/>

    {tab==="due"&&(due.length===0
      ?<Register><Empty icon={CheckCircle2} title="Every asset has been inspected" body="The full register is signed off for this shift."/></Register>
      :<Register><ul aria-label="Assets due for inspection">
        {due.map((eq,i)=><li key={eq.id} className="dris-worklist-row flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3" style={{borderTop:i?`1px solid ${C.line}`:"none"}}>
          <Timer size={17} className="shrink-0" style={{color:C.amber}} aria-hidden="true"/>
          <div className="min-w-0 flex-1" style={{flexBasis:220}}>
            <div className="flex items-center gap-2 flex-wrap"><span style={{fontSize:14.5,fontWeight:600,color:C.ink}}>{eq.name}</span><Tag>{eq.tag}</Tag></div>
            <p className="mt-0.5" style={{fontSize:13,color:C.muted}}>Last checked {fmtShort(eq.lastInspection)} · {eq.dept}</p></div>
          <div style={{minWidth:110}}><StatusBadge status={eq.status}/></div>
          {onInspect&&<Button size="sm" icon={ClipboardCheck} className="dris-worklist-action" onClick={()=>onInspect(eq)}>Start inspection</Button>}
        </li>)}
      </ul></Register>)}

    {tab==="done"&&<Register><DataTable rows={done} columns={[
      {key:"name",label:"Asset",sortable:true,render:r=><div className="flex items-center gap-2"><Tag>{r.tag}</Tag><span style={{fontWeight:500}}>{r.name}</span></div>},
      {key:"dept",label:"Location",sortable:true,render:r=><span style={{color:C.ink2}}>{r.dept}</span>},
      {key:"by",label:"Inspected by",render:r=>{const rec=inspections.filter(i=>i.equipId===r.id).slice(-1)[0];const nm=rec?.by||user.name;
        return <span>{nm}</span>;}},
      {key:"res",label:"Result",render:r=>{const rec=inspections.filter(i=>i.equipId===r.id).slice(-1)[0];const pass=rec?rec.answers.every(Boolean):true;
        return pass?<span className="inline-flex items-center gap-1.5" style={{color:C.green,fontWeight:500}}><CheckCircle2 size={15}/> All checks passed</span>
          :<span className="inline-flex items-center gap-1.5" style={{color:C.red,fontWeight:500}}><XCircle size={15}/> Fault reported</span>;}},
      {key:"date",label:"Date",render:()=><span className="tabular" style={{color:C.ink2}}>{fmtShort(todayStr())}</span>},
    ]}/></Register>}

    {tab==="flagged"&&<Register>
      {flagged.length===0&&<Empty icon={ShieldCheck} title="No faults reported" body="Every completed inspection passed all three checks."/>}
      {flagged.map((i,idx)=>{ const eq=equipment.find(e=>e.id===i.equipId); const qs=eq?.kind==="Portable"?PORTABLE_Q:ROOM_Q;
        return <article key={i.id} className="p-4" style={{borderTop:idx?`1px solid ${C.line}`:"none",boxShadow:`inset 3px 0 0 ${C.red}`}}>
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div className="flex items-start gap-3">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" style={{color:C.red}} aria-hidden="true"/>
              <div><div className="flex items-center gap-2 flex-wrap"><span style={{fontSize:15,fontWeight:600,color:C.ink}}>{eq?.name}</span><Tag>{i.id.slice(0,8)}</Tag></div>
                <p className="mt-0.5" style={{fontSize:13,color:C.muted}}>Reported by {i.by} · {fmtDate(i.date)}</p></div></div>
            <StatusBadge status={eq?.status||"Offline"}/></div>
          <div className="space-y-1.5 mb-3.5 pl-1">
            {i.answers.map((a,ix)=><div key={ix} className="flex items-start gap-2" style={{fontSize:13.5}}>
              {a?<CheckCircle2 size={14} style={{color:C.green}} className="mt-0.5 shrink-0"/>:<XCircle size={14} style={{color:C.red}} className="mt-0.5 shrink-0"/>}
              <span style={{color:a?C.muted:C.ink,fontWeight:a?400:600}}>{qs[ix]}</span></div>)}</div>
          {i.comment&&<div className="flex gap-2 p-3 rounded" style={{background:C.surface2,border:`1px solid ${C.line}`}}>
            <MessageSquare size={14} style={{color:C.muted}} className="mt-0.5 shrink-0"/><p style={{fontSize:13.5,color:C.ink2,lineHeight:1.55}}>{i.comment}</p></div>}
        </article>; })}
    </Register>}
  </div>;
}

/* ═══ TICKETS PAGE ═══ */
function TicketsPage({tickets,equipment,user,onCreate,onComment,onPhoto,loading}){
  const [sel,setSel]=useState(null); const [draft,setDraft]=useState(""); const [tab,setTab]=useState("All");
  const canCreate=canManageTickets(user);
  const tone={Open:C.amber,"In Progress":C.blue,"With Biomedical":C.blue,Closed:C.muted};
  const bg={Open:C.amber50,"In Progress":C.blue50,"With Biomedical":C.blue50,Closed:C.grey50};
  const shown=tab==="All"?tickets:tab==="Active"?tickets.filter(t=>t.status!=="Closed"):tickets.filter(t=>t.status==="Closed");
  return <div>
    <PageHead crumbs={["Operations","Maintenance"]} eyebrow="Fault escalation" title="Maintenance tickets"
      desc="Raised by supervisors and routed to Biomedical Engineering."
      action={canCreate?<Button size="sm" icon={Plus} onClick={onCreate}>New ticket</Button>
        :<span className="flex items-center gap-1.5 px-3 rounded" style={{minHeight:34,border:`1px solid ${C.line}`,fontSize:13,color:C.muted}}><Lock size={13}/> Supervisors raise tickets</span>}/>
    {!canCreate&&<Note className="mb-4">Report faults through the daily inspection. A supervisor reviews every failed check and raises the maintenance ticket from there.</Note>}
    <Tabs className="mb-0" label="Ticket filter" value={tab} onChange={setTab} options={[
      {value:"All",label:"All",count:tickets.length},{value:"Active",label:"Active",count:tickets.filter(t=>t.status!=="Closed").length},
      {value:"Closed",label:"Closed",count:tickets.filter(t=>t.status==="Closed").length}]}/>
    <div className="grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-y-6">
      <div className="min-w-0">
        {loading?<Card>{[0,1,2].map(i=><div key={i} className="p-4" style={{borderTop:i?`1px solid ${C.line}`:"none"}}><Skeleton w="30%" h={11}/><Skeleton w="70%" h={15} className="mt-2.5"/><Skeleton h={10} className="mt-3"/></div>)}</Card>
        :<Register><ul aria-label="Maintenance tickets">{shown.map((t,i)=>{ const eq=equipment.find(e=>e.id===t.equipId); const on=sel?.id===t.id;
          return <li key={t.id}><button type="button" aria-pressed={on} className="w-full text-left p-4 block" style={{borderTop:i?`1px solid ${C.line}`:"none",background:on?C.blue50:"transparent",boxShadow:on?`inset 3px 0 0 ${C.blue}`:"none"}} onClick={()=>setSel(t)}>
            <div className="flex items-start justify-between gap-3 mb-1.5">
              <div className="min-w-0 flex-1"><div className="flex items-center gap-3 flex-wrap mb-1"><Tag tone="blue">{t.id}</Tag><Priority value={t.priority}/></div>
                <h3 style={{fontSize:15,fontWeight:600,color:C.ink}}>{t.problem}</h3>
                <p className="mt-0.5 flex items-center gap-1.5 flex-wrap" style={{fontSize:13,color:C.muted}}>
                  <span style={{fontWeight:500,color:C.ink2}}>{eq?.name}</span><span>·</span>{t.createdBy}<span>·</span><span className="tabular">{fmtShort(t.date)}</span></p></div>
              <span className="inline-flex items-center gap-1.5 shrink-0" style={{color:tone[t.status],fontSize:13,fontWeight:500}}><span aria-hidden="true" style={{width:8,height:8,borderRadius:2,background:tone[t.status]}}/>{t.status}</span></div>
            <p style={{fontSize:13.5,color:C.ink2,lineHeight:1.55,display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical",overflow:"hidden"}}>{t.description}</p>
            {(t.comments.length>0||t.photos?.length>0)&&<div className="flex items-center gap-4 mt-2" style={{fontSize:12.5,color:C.muted}}>
              {t.comments.length>0&&<span className="flex items-center gap-1.5"><MessageSquare size={13}/> {t.comments.length} {t.comments.length===1?"comment":"comments"}</span>}
              {t.photos?.length>0&&<span className="flex items-center gap-1.5"><Camera size={13}/> {t.photos.length} {t.photos.length===1?"photo":"photos"}</span>}</div>}
          </button></li>; })}</ul></Register>}
      </div>
      <div className="min-w-0 lg:pl-6">
        {sel?<div className="dris-pane lg:sticky lg:top-4 pt-4" style={{borderTop:`2px solid ${C.rail}`}}>
          <div className="flex items-center justify-between mb-2"><Tag tone="blue">{sel.id}</Tag>
            <button onClick={()=>setSel(null)} aria-label="Close ticket" className="dris-icon-btn rounded -mr-2" style={{color:C.muted}}><X size={17}/></button></div>
          <h3 style={{fontSize:17,fontWeight:600,color:C.ink}}>{sel.problem}</h3>
          <div className="flex gap-4 mt-2 mb-4"><Priority value={sel.priority}/>
            <span className="inline-flex items-center gap-1.5" style={{color:tone[sel.status],fontSize:13,fontWeight:500}}><span aria-hidden="true" style={{width:8,height:8,borderRadius:2,background:tone[sel.status]}}/>{sel.status}</span></div>
          <dl className="space-y-2 mb-4 pb-4" style={{borderBottom:`1px solid ${C.line}`}}>
            {[["Equipment",equipment.find(e=>e.id===sel.equipId)?.name],["Raised by",sel.createdBy],["Date",fmtDate(sel.date)]].map(([k,v])=>
              <div key={k} className="flex justify-between gap-2" style={{fontSize:13.5}}><dt style={{color:C.muted}}>{k}</dt><dd style={{color:C.ink,fontWeight:500}}>{v}</dd></div>)}</dl>
          <p className="mb-5" style={{fontSize:14,color:C.ink2,lineHeight:1.6}}>{sel.description}</p>
          <TicketPhotoGallery C={C} ticket={sel} canAdd={canManageTickets(user)} onAdded={(id,pid)=>{onPhoto(id,pid);setSel(x=>x&&x.id===id?{...x,photos:[...(x.photos||[]),pid]}:x);}}/>
          <div className="mb-2" style={{fontSize:14,fontWeight:600,color:C.ink}}>Activity ({sel.comments.length})</div>
          <div className="space-y-2.5 mb-4">
            {sel.comments.length===0&&<p style={{fontSize:13.5,color:C.muted}}>No comments yet.</p>}
            {sel.comments.map((c,i)=><div key={i} className="pl-3" style={{borderLeft:`2px solid ${C.line}`}}>
                <div className="flex justify-between items-baseline gap-2 mb-0.5"><span style={{fontSize:13.5,fontWeight:600,color:C.ink}}>{c.by}</span><span className="tabular" style={{fontSize:12.5,color:C.muted}}>{c.at}</span></div>
                <p style={{fontSize:13.5,color:C.ink2,lineHeight:1.5}}>{c.text}</p></div>)}</div>
          {canManageTickets(user)?<div className="flex gap-2">
            <input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Add a comment" aria-label="Add a comment" style={inputStyle}/>
            <Button size="sm" icon={Send} disabled={!draft.trim()} onClick={()=>{onComment(sel.id,draft);setSel({...sel,comments:[...sel.comments,{by:user.name,at:"now",text:draft}]});setDraft("");}}/>
          </div>:<p style={{fontSize:13,color:C.muted}}>Comments are restricted to supervisors and above.</p>}
        </div>
        :<div className="pt-2" style={{borderTop:`2px solid ${C.line}`}}><Empty icon={FileText} title="Select a ticket" body="Choose a ticket to read the full description, repair history and comments."/></div>}
      </div>
    </div>
  </div>;
}

/* ═══ REPORTS PAGE ═══ */
function ReportsPage({equipment,tickets,user,loading}){
  const [range,setRange]=useState("30d");
  const byStatus=["Available","In Use","Reserved","Maintenance","Offline"]
    .map(s=>({name:s,value:equipment.filter(e=>e.status===s).length,fill:STATUS[s].dot})).filter(d=>d.value>0);
  const pct=equipment.length?Math.round((equipment.filter(e=>e.lastInspection===todayStr()).length/equipment.length)*100):0;
  return <div>
    <PageHead crumbs={["Insights","Reports"]} eyebrow="Department analytics" title="Reports"
      desc="Utilisation, compliance and downtime across the radiology asset register."
      action={<div className="flex gap-2">
        <Segmented size="sm" value={range} onChange={setRange} options={[{value:"7d",label:"7d"},{value:"30d",label:"30d"},{value:"90d",label:"90d"}]}/>
        <Button variant="secondary" size="sm" icon={Download} onClick={()=>window.print()}>Export PDF</Button></div>}/>
    {atLeast(user,"Manager")&&<Note tone="info" icon={Building2} className="mb-5">
        Viewing <strong>King Abdulaziz Medical City</strong>. {user.role==="Operations"?"All imaging modalities are in scope.":"Switch facility from Settings to compare sites."}</Note>}
    <Tally className="mb-6">
      <StatCard label="Compliance" value={pct} suffix="%" tone={C.green} trend={3} sub="Inspected today" loading={loading} delay={0}/>
      <StatCard label="Downtime" value={47} suffix="h" tone={C.amber} trend={-14} sub="July to date" loading={loading} delay={45}/>
      <StatCard label="Open tickets" value={tickets.filter(t=>t.status!=="Closed").length} tone={C.red} sub="All assets" loading={loading} delay={90}/>
      <StatCard label="Mean repair" value={3} suffix=".2d" tone={C.ink} sub="Last 90 days" trend={-9} loading={loading} delay={135}/>
    </Tally>
    <div className="dris-sheet grid lg:grid-cols-2 mb-8">
      <div className="dris-sheet-cell"><SubHead title="Equipment utilisation" desc="Active session hours this week"/>
        <div style={{height:250}}><ResponsiveContainer width="100%" height="100%">
          <BarChart data={UTILISATION} margin={{top:4,right:4,left:-22,bottom:0}}>
            <CartesianGrid stroke={C.line} vertical={false}/>
            <XAxis dataKey="name" tick={{fontSize:11.5,fill:C.muted,fontFamily:mono}} axisLine={false} tickLine={false}/>
            <YAxis tick={{fontSize:11.5,fill:C.muted,fontFamily:mono}} axisLine={false} tickLine={false}/>
            <Tooltip content={<ChartTip unit="hours" name="Session time"/>} cursor={{fill:C.canvas}}/>
            <Bar dataKey="hours" radius={[2,2,0,0]} isAnimationActive={false}>
              {UTILISATION.map((d,i)=><Cell key={i} fill={d.hours>35?C.blueDeep:C.blue}/>)}</Bar>
          </BarChart></ResponsiveContainer></div></div>
      <div className="dris-sheet-cell"><SubHead title="Inspection compliance" desc="Weekly completion rate"/>
        <div style={{height:250}}><ResponsiveContainer width="100%" height="100%">
          <LineChart data={COMPLIANCE} margin={{top:4,right:4,left:-22,bottom:0}}>
            <CartesianGrid stroke={C.line} vertical={false}/>
            <XAxis dataKey="week" tick={{fontSize:11.5,fill:C.muted,fontFamily:mono}} axisLine={false} tickLine={false}/>
            <YAxis domain={[80,100]} tick={{fontSize:11.5,fill:C.muted,fontFamily:mono}} axisLine={false} tickLine={false}/>
            <Tooltip content={<ChartTip unit="%" name="Compliance"/>} cursor={{stroke:C.lineStrong,strokeDasharray:"3 3"}}/>
            <Line type="monotone" dataKey="pct" stroke={C.green} strokeWidth={2}
              dot={{r:3,fill:C.paper,stroke:C.green,strokeWidth:2}} activeDot={{r:5,fill:C.green,stroke:C.paper,strokeWidth:2}} isAnimationActive={false}/>
          </LineChart></ResponsiveContainer></div></div>
      <div className="dris-sheet-cell"><SubHead title="Downtime" desc="Hours out of service by month"/>
        <div style={{height:230}}><ResponsiveContainer width="100%" height="100%">
          <AreaChart data={DOWNTIME} margin={{top:4,right:4,left:-22,bottom:0}}>
            <CartesianGrid stroke={C.line} vertical={false}/>
            <XAxis dataKey="month" tick={{fontSize:11.5,fill:C.muted,fontFamily:mono}} axisLine={false} tickLine={false}/>
            <YAxis tick={{fontSize:11.5,fill:C.muted,fontFamily:mono}} axisLine={false} tickLine={false}/>
            <Tooltip content={<ChartTip unit="hours" name="Downtime"/>} cursor={{stroke:C.lineStrong,strokeDasharray:"3 3"}}/>
            <Area type="monotone" dataKey="hours" stroke={C.amber} strokeWidth={2.2} fill={C.amber} fillOpacity={0.12} isAnimationActive={false}/>
          </AreaChart></ResponsiveContainer></div></div>
      <div className="dris-sheet-cell"><SubHead title="Fleet status" desc="Current distribution across the register"/>
        <div className="flex items-center gap-4">
          <div style={{height:200,flex:1}}><ResponsiveContainer width="100%" height="100%">
            <PieChart><Pie data={byStatus} dataKey="value" nameKey="name" innerRadius={52} outerRadius={80} paddingAngle={1} isAnimationActive={false}>
              {byStatus.map((d,i)=><Cell key={i} fill={d.fill} stroke={C.paper} strokeWidth={2}/>)}</Pie>
              <Tooltip content={<ChartTip unit="assets"/>}/></PieChart></ResponsiveContainer></div>
          <div className="space-y-2 pr-2">{byStatus.map(d=><div key={d.name} className="flex items-center gap-2">
            <span className="w-2 h-2 shrink-0" style={{background:d.fill}}/>
            <span className="flex-1" style={{fontSize:13,color:C.muted}}>{d.name}</span>
            <span style={{fontFamily:mono,fontSize:13,fontWeight:600,color:C.ink}} className="tabular">{d.value}</span></div>)}</div>
        </div></div>
    </div>
    <Section id="rep-history" title="Maintenance history" desc="All tickets raised in the current period"
      action={<Button variant="secondary" size="sm" icon={Download}>CSV</Button>}><Register>
      <DataTable rows={tickets} columns={[
        {key:"id",label:"Ticket",sortable:true,render:r=><Tag tone="blue">{r.id}</Tag>},
        {key:"equipId",label:"Asset",sortable:true,render:r=><span style={{fontWeight:500}}>{equipment.find(e=>e.id===r.equipId)?.name}</span>},
        {key:"problem",label:"Problem",sortable:true},
        {key:"priority",label:"Priority",sortable:true,render:r=><Priority value={r.priority}/>},
        {key:"status",label:"Status",sortable:true,render:r=><span style={{color:C.ink2,fontSize:13}}>{r.status}</span>},
        {key:"date",label:"Raised",sortable:true,render:r=><span style={{fontFamily:mono,fontSize:12.5,color:C.muted}}>{fmtShort(r.date)}</span>},
      ]}/>
    </Register></Section>
  </div>;
}

/* ═══ USERS PAGE ═══ */
function UsersPage({users,current,loading,onAdd,onUpdated}){
  const [q,setQ]=useState(""); const [editing,setEditing]=useState(null);
  const shown=q.trim()?users.filter(u=>u.name.toLowerCase().includes(q.toLowerCase())||u.role.toLowerCase().includes(q.toLowerCase())):users;
  const roleTone={Technologist:C.blue,Supervisor:C.green,Manager:C.amber,Operations:C.red};
  return <div>
    <PageHead crumbs={["Administration","Users"]} eyebrow="Access control" title="Users"
      desc={`${users.length} staff with access to this facility.`}
      action={<Button size="sm" icon={Plus} onClick={onAdd}>Add user</Button>}/>
    <div className="mb-3 w-full sm:max-w-xs">
      <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" style={{color:C.muted}}/>
        <input value={q} onChange={e=>setQ(e.target.value)} aria-label="Search by name or role" placeholder="Search by name or role" style={{...inputStyle,paddingLeft:34,height:38}}/></div>
    </div>
    <Register>
      {loading?<div className="p-6 space-y-4">{[0,1,2,3,4].map(i=><div key={i} className="flex items-center gap-3">
        <Skeleton w={38} h={38} r={19}/><div className="flex-1"><Skeleton w="40%" h={13}/><Skeleton w="25%" h={10} className="mt-1.5"/></div>
        <Skeleton w={80} h={22} r={6}/></div>)}</div>
      :<DataTable rows={shown} empty={<Empty icon={UsersIcon} title="No users match" body="Try a different name or role."/>} columns={[
        {key:"name",label:"Name",sortable:true,render:u=><div className="flex items-center gap-2.5">
          <Avatar name={u.name} size={32} tone={current&&u.id===current.id?C.blue:undefined}/>
          <div><div className="flex items-center gap-1.5"><span style={{fontWeight:600}}>{u.name}</span>
            {current&&u.id===current.id&&<span className="px-1.5 rounded-sm" style={{border:`1px solid ${C.blue100}`,background:C.blue50,color:C.blueDeep,fontSize:11.5,fontWeight:600}}>You</span>}</div>
            <div style={{fontFamily:mono,fontSize:12,color:C.faint}}>{u.username}</div></div></div>},
        {key:"badge",label:"Badge",sortable:true,render:u=><span style={{fontFamily:mono,fontSize:12.5,color:C.muted}}>{u.badge}</span>},
        {key:"role",label:"Role",sortable:true,render:u=><span className="inline-flex items-center gap-1.5" style={{color:C.ink,fontSize:13,fontWeight:500}}><span className="w-2 h-2 shrink-0" style={{background:roleTone[u.role]}}/>{u.role}</span>},
        {key:"department",label:"Department",sortable:true,render:u=><span style={{color:C.muted}}>{u.department}</span>},
        {key:"shift",label:"Shift",render:u=><span style={{fontSize:12.5,color:C.muted}}>{u.shift}</span>},
        {key:"asset_access",label:"Asset pages",render:u=>u.asset_access?<span className="inline-flex items-center gap-1" style={{fontSize:13,fontWeight:500,color:C.green}}><ShieldCheck size={14}/>Unlocked</span>:<span className="inline-flex items-center gap-1" style={{fontSize:13,color:C.muted}}><Lock size={13}/>Locked</span>},
        {key:"status",label:"Status",render:u=>{const on=u.status==="Active";return <span className="inline-flex items-center gap-1.5" style={{color:C.ink,fontSize:13,fontWeight:500}}>
          <span className="w-2 h-2" style={{background:on?C.green:C.red}}/>{u.status}</span>;}},
        {key:"act",label:"",width:40,render:u=><button type="button" aria-label={`Manage ${u.name}`} onClick={e=>{e.stopPropagation();setEditing(u);}} className="dris-icon-btn rounded hover:bg-black/5"><MoreVertical size={15} style={{color:C.muted}}/></button>},
      ]}/>}
    </Register>
    {editing&&<UserActions target={editing} current={current} onClose={()=>setEditing(null)} onUpdated={u=>{onUpdated(u);setEditing(u);}}/>}
  </div>;
}

/* ═══ SETTINGS PAGE ═══ */
/* Read-only settings rows: label and hint on the left, value on the right. Nothing here is editable. */
function ReadOnlyRows({rows}){
  return <dl>{rows.map(([k,v,hint,isMono],i)=><div key={k} className="grid sm:grid-cols-[220px_minmax(0,1fr)] gap-x-6 gap-y-0.5 py-3" style={{borderTop:i?`1px solid ${C.line}`:"none"}}>
    <dt><span style={{fontSize:14,color:C.ink2,fontWeight:500}}>{k}</span>{hint&&<span className="block" style={{fontSize:12.5,color:C.muted}}>{hint}</span>}</dt>
    <dd className="break-words" style={{fontSize:14,color:v?C.ink:C.faint,fontFamily:isMono?mono:sans}}>{v||"—"}</dd></div>)}</dl>;
}
function SettingsPage({user}){
  const [notif,setNotif]=useState({inspection:true,tickets:true,ppm:true,qc:false});
  const [tab,setTab]=useState("display");
  const Toggle=({on,onClick,label})=><button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} className="relative rounded-full shrink-0"
    style={{width:40,height:22,background:on?C.blue:C.lineStrong,transition:"background .15s"}}>
    <span className="absolute rounded-full bg-white" style={{width:18,height:18,top:2,left:on?20:2,transition:"left .15s"}}/></button>;
  return <div>
    <PageHead crumbs={["Administration","Settings"]} eyebrow="Preferences" title="Settings" desc="Manage your profile, alerts and session rules."/>
    <div className="grid lg:grid-cols-[200px_minmax(0,1fr)] gap-x-8 gap-y-5">
    <Tabs vertical label="Settings sections" value={tab} onChange={setTab} options={[
      {value:"display",label:"Display"},{value:"profile",label:"Profile"},{value:"notifications",label:"Notifications"},{value:"sessions",label:"Sessions"},{value:"about",label:"About"}]}/>
    <div className="min-w-0">
    {tab==="display"&&<Preferences C={C} dark={DARK_MODE}/>}
    <div className="max-w-3xl space-y-5">
      {tab==="profile"&&<div className="dris-form">
        <div className="flex flex-wrap items-center gap-4 mb-5 pb-5" style={{borderBottom:`1px solid ${C.line}`}}>
          <Avatar name={user.name} size={48}/><div className="min-w-0">
            <div style={{fontSize:T.section,fontWeight:600,color:C.ink}}>{user.name}</div>
            <div style={{fontSize:13,color:C.muted}}>{user.role} · {user.department}</div></div>
          </div>
        <ReadOnlyRows rows={[["Full name",user.name],["Badge number",user.badge,null,true],["Email",user.email],
          ["Department",user.department],["Shift pattern",user.shift],["Role",user.role,{Technologist:"Roles are assigned by a supervisor.",Supervisor:"Roles are assigned by a manager.",Manager:"Roles are assigned by operations."}[user.role]]]}/>
      </div>}
      {tab==="notifications"&&<div className="dris-form">
        <SubHead title="Notifications" desc="Choose what DRIS sends you."/>
        <div>{[["inspection","Inspection due","Alerts when an asset has not been inspected by the start of a shift."],
          ["tickets","Ticket updates","Status changes and comments on tickets you raised."],
          ["ppm","Planned maintenance","Reminders 14 days before a scheduled PPM."],
          ["qc","Quality control","Notices when Medical Physics schedules or completes QC."]].map(([k,t,b],i)=>
          <div key={k} className="flex items-start justify-between gap-5 py-3.5" style={{borderBottom:i<3?`1px solid ${C.line}`:"none"}}>
            <div><div style={{fontSize:14,fontWeight:600,color:C.ink}}>{t}</div>
              <div className="mt-0.5" style={{fontSize:13,color:C.muted,lineHeight:1.55}}>{b}</div></div>
            <Toggle label={t} on={notif[k]} onClick={()=>setNotif({...notif,[k]:!notif[k]})}/></div>)}</div>
      </div>}
      {tab==="sessions"&&<div className="dris-form">
        <SubHead title="NFC sessions" desc="Applies to every technologist in this department."/>
        <ReadOnlyRows rows={[["Activation window","60 seconds","Time allowed to confirm after tapping a card."],
          ["Concurrent sessions","1 per user","One machine per technologist at a time."],
          ["Auto end after","4 hours","Idle sessions close automatically."],
          ["Reader mode","NFC card + badge fallback"]]}/>
      </div>}
      {tab==="about"&&<div className="dris-form">
        <div className="flex items-center gap-3 mb-5 pb-5" style={{borderBottom:`1px solid ${C.line}`}}>
          <BrandMark size={44}/><div><div style={{fontFamily:mono,fontSize:18,fontWeight:600,color:C.ink,letterSpacing:".04em"}}>DRIS</div>
            <div style={{fontSize:12.5,color:C.muted}}>Improve Safety. Ensure Readiness.</div></div></div>
        <dl className="space-y-3">{[["System","Daily Radiology Inspection & Equipment Management System"],["Version","1.0"],
          ["Website","radvision.online"],["Facility","King Abdulaziz Medical City"],
          ["Operator","Ministry of National Guard Health Affairs"],["Support","ext. 50725 · ALMUTAIRIOM2@MNGHA.MED.SA"]].map(([k,v])=>
          <div key={k} className="flex flex-col sm:flex-row sm:justify-between gap-0.5 sm:gap-6" style={{fontSize:14}}>
            <dt style={{color:C.muted}}>{k}</dt><dd className="sm:text-right break-words" style={{color:C.ink,fontWeight:500}}>{v}</dd></div>)}</dl>
      </div>}
    </div>
    </div></div>
  </div>;
}

/* ═══ NFC MODAL ═══ */
/* A physical NFC tag on a machine holds a link with that machine's secret code, e.g. https://radvision.online/?t=k3v9q2m7xp.
   Tapping it opens DRIS; the code is kept through sign-in, checked by the server, and gives a 10-minute scan proof.
   Machines marked tagRequired only allow a session or daily inspection with that proof. */
const TAG_KEY="dris-scanned-tag";
const SCAN_MS=9.5*60*1000; // a little under the server's 10 minutes
try{ const q=new URLSearchParams(window.location.search); const t=q.get("t");
  if(t){ sessionStorage.setItem(TAG_KEY,t.trim().slice(0,64)); q.delete("t");
    const rest=q.toString(); window.history.replaceState(null,"",window.location.pathname+(rest?`?${rest}`:"")+window.location.hash); } }catch{}

function ScanPrompt({equip,action,onClose}){
  if(!equip) return null;
  return <Modal open onClose={onClose} icon={Nfc} title="Scan the equipment tag" subtitle={`${equip.name} · ${equip.tag}`}
    footer={<Button variant="secondary" onClick={onClose}>Close</Button>}>
    <div className="py-2" style={{fontSize:13.5,color:C.ink,lineHeight:1.65}}>
      <p>{action==="inspection"?"The daily inspection":"A session"} on {equip.name} can only start at the machine.</p>
      <p className="mt-2" style={{color:C.muted}}>Hold the top of your phone against the NFC tag on {equip.name}. DRIS opens and continues from there.</p></div>
  </Modal>;
}

function NfcModal({open,equip,user,viaTag,canActivate=true,onInspect,onClose,onConfirm}){
  const [phase,setPhase]=useState("tap"); const [left,setLeft]=useState(60);
  useEffect(()=>{ if(!open) return; setLeft(60);
    if(viaTag){ setPhase("confirm"); return; } setPhase("tap");
    const t=setTimeout(()=>setPhase("confirm"),1500); return ()=>clearTimeout(t); },[open,equip?.id,viaTag]);
  useEffect(()=>{ if(phase!=="confirm") return; if(left<=0){setPhase("expired");return;}
    const t=setTimeout(()=>setLeft(l=>l-1),1000); return ()=>clearTimeout(t); },[phase,left]);
  if(!open||!equip) return null;
  return <Modal open={open} onClose={onClose} icon={Nfc} title="Start session" subtitle={`${equip.name} · ${equip.tag}`}
    footer={phase==="confirm"?<><Button variant="secondary" onClick={onClose}>Cancel</Button>{onInspect&&<Button variant="secondary" icon={ClipboardCheck} onClick={onInspect}>Daily inspection</Button>}{canActivate&&<Button icon={CheckCircle2} onClick={onConfirm}>Activate session</Button>}</>
      :phase==="expired"?<><Button variant="secondary" onClick={onClose}>Close</Button><Button icon={RefreshCw} onClick={()=>{setLeft(60);setPhase("confirm");}}>Tap again</Button></>
      :null}>
    {phase==="tap"&&<div className="flex flex-col items-center py-10">
      <div className="relative mb-6">{[0,1,2].map(i=><span key={i} className="absolute inset-0 rounded-full" style={{background:C.blue50,animation:`ping 2s cubic-bezier(0,0,.2,1) ${i*.5}s infinite`}}/>)}
        <div className="relative w-24 h-24 rounded-full flex items-center justify-center" style={{background:C.blue50,border:`1px solid ${C.blue100}`}}><Nfc size={38} style={{color:C.blue}} strokeWidth={1.8}/></div></div>
      <p style={{fontSize:14.5,fontWeight:600,color:C.ink}}>Hold your card against the reader</p>
      <p className="mt-1.5" style={{fontSize:13,color:C.muted}}>Reading badge…</p></div>}
    {phase==="confirm"&&<div style={{animation:`fadeRise .3s ${EASE}`}}>
      <div className="flex items-center gap-3 p-3.5 rounded-xl mb-4" style={{background:C.green50,border:`1px solid #C8E6D5`}}>
        <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{background:"#CFEBDC"}}><CheckCircle2 size={18} style={{color:C.green}}/></div>
        <div><div style={{fontSize:13.5,fontWeight:700,color:"#0C5C36"}}>{viaTag?"Equipment tag scanned":"Card recognised"}</div>
          <div style={{fontSize:12.5,color:C.green}}>{viaTag?`${equip.tag} · ${user.name}`:<>{user.name}{user.badge&&` · Badge ${user.badge}`}</>}</div></div></div>
      <div className="flex items-center gap-4 p-4 rounded-xl mb-4" style={{background:C.canvas,border:`1px solid ${C.line}`}}>
        <div className="relative shrink-0"><CountRing value={left} total={60} size={54}/>
          <span className="absolute inset-0 flex items-center justify-center" style={{fontFamily:mono,fontSize:15,fontWeight:700,color:left<=15?C.red:C.ink}}>{left}</span></div>
        <div><div style={{fontSize:13.5,fontWeight:600,color:C.ink}}>Confirm within {left} seconds</div>
          <div className="mt-0.5" style={{fontSize:12.5,color:C.muted,lineHeight:1.5}}>The request expires if it is not activated in time.</div></div></div>
      <dl className="space-y-2.5">{[["Equipment",equip.name],["Asset tag",equip.tag],["Location",equip.dept],["Model",equip.model]].map(([k,v])=>
        <div key={k} className="flex justify-between gap-3" style={{fontSize:13}}><dt style={{color:C.faint}}>{k}</dt>
          <dd style={{color:C.ink,fontWeight:500,fontFamily:k==="Asset tag"?mono:sans}}>{v}</dd></div>)}</dl></div>}
    {phase==="expired"&&<div className="flex flex-col items-center py-10 text-center" style={{animation:`fadeRise .3s ${EASE}`}}>
      <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4" style={{background:C.red50}}><Clock size={28} style={{color:C.red}}/></div>
      <p style={{fontSize:14.5,fontWeight:600,color:C.ink}}>The activation window closed</p>
      <p className="mt-1.5 max-w-xs" style={{fontSize:13,color:C.muted,lineHeight:1.6}}>Sessions must be confirmed within 60 seconds of the card being read. Tap again to restart.</p></div>}
  </Modal>;
}

/* ═══ INSPECTION MODAL ═══ */
function InspectionModal({open,equip,user,onClose,onSubmit}){
  const qs=equip?.kind==="Portable"?PORTABLE_Q:ROOM_Q;
  const [ans,setAns]=useState([null,null,null]); const [comment,setComment]=useState("");
  useEffect(()=>{ if(open){setAns([null,null,null]);setComment("");} },[open,equip?.id]);
  if(!open||!equip) return null;
  const done=ans.filter(a=>a!==null).length; const complete=done===3; const anyNo=ans.some(a=>a===false);
  return <Modal open={open} onClose={onClose} icon={ClipboardCheck} title="Daily inspection" subtitle={`${equip.name} · ${equip.tag}`} width="max-w-xl"
    footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button disabled={!complete} onClick={()=>onSubmit(equip,ans,comment)}>Submit inspection</Button></>}>
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 p-3 rounded-xl" style={{background:C.canvas,border:`1px solid ${C.line}`}}>
        <div className="flex items-center gap-2.5"><Avatar name={user.name} size={30}/>
          <div><div style={{fontSize:12.5,fontWeight:600,color:C.ink}}>{user.name}</div><div style={{fontSize:11.5,color:C.muted}}>{fmtDate(todayStr())}</div></div></div>
        <div className="text-right"><div style={{fontFamily:mono,fontSize:13,fontWeight:700,color:complete?C.green:C.muted}}>{done}/3</div><div style={{fontSize:11,color:C.faint}}>answered</div></div>
      </div>
      {qs.map((q,i)=><div key={i} className="p-4 rounded-xl" style={{border:`1px solid ${ans[i]===false?"#F5C6C0":C.line}`,background:ans[i]===false?C.red50:C.paper,transition:`all .25s ${EASE}`}}>
        <div className="flex gap-2.5 mb-3">
          <span className="shrink-0 w-6 h-6 rounded-md flex items-center justify-center"
            style={{fontFamily:mono,fontSize:11,fontWeight:700,background:ans[i]!==null?C.blue:C.sunken,color:ans[i]!==null?"#fff":C.muted,transition:`all .25s ${EASE}`}}>{i+1}</span>
          <p style={{fontSize:13.5,fontWeight:600,color:C.ink,lineHeight:1.5}}>{q}</p></div>
        <div className="flex gap-2" style={{paddingLeft:34}}>
          {[["Yes",true],["No",false]].map(([label,val])=>{ const on=ans[i]===val; const good=val===true;
            return <button key={label} onClick={()=>{const n=[...ans];n[i]=val;setAns(n);}} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg font-semibold"
              style={{minHeight:44,fontSize:14,background:on?(good?C.green50:C.red50):C.paper,color:on?(good?C.green:C.red):C.muted,border:`1.5px solid ${on?(good?C.green:C.red):C.line}`,transition:`all .2s ${EASE}`}}>
              {on?(good?<CheckCircle2 size={15}/>:<XCircle size={15}/>):<Circle size={15} style={{opacity:.4}}/>}{label}</button>; })}</div>
      </div>)}
      {anyNo&&<div className="p-4 rounded-xl" style={{background:C.red50,border:`1px solid #F5C6C0`,animation:`fadeRise .3s ${EASE}`}}>
        <div className="flex gap-2.5 mb-2.5"><AlertTriangle size={16} style={{color:C.red}} className="mt-0.5 shrink-0"/>
          <div><p style={{fontSize:13,fontWeight:700,color:"#8A1C13"}}>Describe the fault</p>
            <p className="mt-0.5" style={{fontSize:12.5,color:"#A3352B",lineHeight:1.5}}>A supervisor reviews this before raising a maintenance ticket.</p></div></div>
        <textarea rows={3} value={comment} onChange={e=>setComment(e.target.value)}
          placeholder="What is wrong with the equipment?" style={{...inputStyle,resize:"vertical"}}/></div>}
    </div>
  </Modal>;
}

/* ═══ TICKET MODAL ═══ */
function TicketModal({open,equipment,user,onClose,onSubmit}){
  const [f,setF]=useState({equipId:"",problem:"",priority:"Medium",description:"",photos:[]});
  const [busy,setBusy]=useState(false);
  useEffect(()=>{ if(open) setF({equipId:equipment[0]?.id||"",problem:"",priority:"Medium",description:"",photos:[]}); },[open]);
  if(!open) return null;
  const valid=f.equipId&&f.problem.trim()&&f.description.trim();
  return <Modal open={open} onClose={onClose} icon={Wrench} title="New maintenance ticket" subtitle="Routed to Biomedical Engineering" width="max-w-xl"
    footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={Send} disabled={!valid||busy} onClick={async()=>{setBusy(true);try{await onSubmit(f);}finally{setBusy(false);}}}>{busy?"Submitting…":"Submit ticket"}</Button></>}>
    <div className="space-y-4">
      <Field label="Equipment" required><select value={f.equipId} onChange={e=>setF({...f,equipId:e.target.value})} style={inputStyle}>
        {equipment.map(e=><option key={e.id} value={e.id}>{e.name} — {e.tag}</option>)}</select></Field>
      <Field label="Problem" required><input value={f.problem} onChange={e=>setF({...f,problem:e.target.value})} placeholder="Short summary of the fault" style={inputStyle}/></Field>
      <Field label="Priority"><div className="grid grid-cols-4 gap-2">
        {["Low","Medium","High","Critical"].map(p=>{ const on=f.priority===p; const cols={Low:C.muted,Medium:C.blue,High:C.amber,Critical:C.red};
          return <button key={p} onClick={()=>setF({...f,priority:p})} className="rounded-lg font-semibold"
            style={{height:38,fontSize:12.5,background:on?`${cols[p]}12`:C.paper,color:on?cols[p]:C.muted,border:`1.5px solid ${on?cols[p]:C.line}`,transition:`all .2s ${EASE}`}}>{p}</button>; })}</div></Field>
      <Field label="Description" required hint="Include fault codes, when it started and any steps already taken.">
        <textarea rows={4} value={f.description} onChange={e=>setF({...f,description:e.target.value})} placeholder="Describe the fault in detail" style={{...inputStyle,resize:"vertical"}}/></Field>
      <Field label="Photos" hint="Optional. Take a photo of the fault or the error screen (up to 6).">
        <PhotoPicker C={C} photos={f.photos} setPhotos={u=>setF(x=>({...x,photos:typeof u==="function"?u(x.photos):u}))}/></Field>
      <div className="flex items-center justify-between p-3 rounded-xl" style={{background:C.canvas,border:`1px solid ${C.line}`}}>
        <span style={{fontSize:12.5,color:C.faint}}>Raised by</span>
        <span className="flex items-center gap-2"><Avatar name={user.name} size={24}/>
          <span style={{fontSize:12.5,color:C.ink,fontWeight:500}}>{user.name} · {fmtShort(todayStr())}</span></span></div>
    </div>
  </Modal>;
}

/* ═══ EQUIPMENT DRAWER ═══ */
function EquipmentDrawer({equip,inspections,tickets,onClose,onStart,canStart}){
  const [tab,setTab]=useState("overview");
  useEffect(()=>{ if(equip) setTab("overview"); },[equip?.id]);
  if(!equip) return null;
  const history=inspections.filter(i=>i.equipId===equip.id);
  const eqTickets=tickets.filter(t=>t.equipId===equip.id);
  const qs=equip.kind==="Portable"?PORTABLE_Q:ROOM_Q;
  const s=STATUS[equip.status];
  return <div className="fixed inset-0 z-50 flex justify-end" style={{background:"rgba(13,31,51,.45)",backdropFilter:"blur(2px)",animation:`fadeIn .2s ${EASE}`}} onClick={onClose}>
    <div className="w-full max-w-md h-full overflow-y-auto" style={{background:C.paper,boxShadow:E.e4,animation:`slideLeft .34s ${EASE}`}} onClick={e=>e.stopPropagation()}>
      <div style={{height:4,background:s.dot}}/>
      <div className="sticky top-0 z-10 px-5 py-4" style={{background:DARK_MODE?"rgba(19,34,53,.92)":"rgba(255,255,255,.92)",backdropFilter:"blur(10px)",borderBottom:`1px solid ${C.line}`}}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{background:s.bg,border:`1px solid ${s.dot}22`}}>
              {equip.kind==="Portable"?<PortableXray size={20} style={{color:s.fg}}/>:<XrayRoom size={20} style={{color:s.fg}}/>}</div>
            <div className="min-w-0">
              <h3 className="truncate" style={{fontSize:16,fontWeight:700,color:C.ink,letterSpacing:"-.015em"}}>{equip.name}</h3>
              <div className="flex items-center gap-1.5 mt-1"><Tag>{equip.tag}</Tag><StatusBadge status={equip.status}/></div></div></div>
          <button onClick={onClose} className="p-1.5 rounded-lg shrink-0" style={{color:C.faint}}><X size={17}/></button></div>
        <div className="mt-3.5"><Segmented size="sm" value={tab} onChange={setTab} options={[{value:"overview",label:"Overview"},{value:"checks",label:"Checks",count:history.length},{value:"tickets",label:"Tickets",count:eqTickets.length}]}/></div>
      </div>
      <div className="p-5 space-y-5">
        {tab==="overview"&&<div className="space-y-5" style={{animation:`fadeRise .3s ${EASE}`}}>
          <div className="grid grid-cols-2 gap-3">
            {[["Exposures",equip.exposures||"—","this month"],["Uptime",equip.uptime?`${equip.uptime}%`:"—","last 30 days"]].map(([l,v,s2])=>
              <div key={l} className="p-3.5 rounded-xl" style={{background:C.canvas,border:`1px solid ${C.line}`}}>
                <div style={{fontSize:10.5,fontWeight:700,color:C.faint,letterSpacing:".06em",textTransform:"uppercase"}}>{l}</div>
                <div className="mt-1.5" style={{fontFamily:mono,fontSize:20,fontWeight:700,color:C.ink}}>{v}</div>
                <div style={{fontSize:11,color:C.faint}}>{s2}</div></div>)}</div>
          {equip.battery!==null&&<div>
            <div className="flex items-center justify-between mb-2">
              <span className="flex items-center gap-1.5" style={{fontSize:12.5,color:C.muted,fontWeight:500}}><Battery size={14}/> Detector charge</span>
              <span style={{fontFamily:mono,fontSize:13,fontWeight:700,color:equip.battery<25?C.red:C.ink}}>{equip.battery}%</span></div>
            <Progress value={equip.battery} tone={equip.battery<25?C.red:equip.battery<50?C.amber:C.green} height={6}/></div>}
          <div><div className="mb-2.5" style={{fontSize:10.5,fontWeight:700,color:C.muted,letterSpacing:".07em",textTransform:"uppercase"}}>Asset record</div>
            <dl className="space-y-2.5">{[["Model",equip.model],["Serial",equip.serial],["Location",equip.dept],
              ["Operator",equip.user||"Unassigned"],["Last inspection",fmtDate(equip.lastInspection)],
              ["Next PPM",fmtDate(equip.nextPPM)],["Next QC",fmtDate(equip.nextQC)]].map(([k,v])=>
              <div key={k} className="flex justify-between gap-3" style={{fontSize:13}}><dt style={{color:C.faint}}>{k}</dt>
                <dd className="text-right" style={{color:v==="Unassigned"?C.faint:C.ink,fontWeight:500,fontFamily:k==="Serial"?mono:sans}}>{v}</dd></div>)}</dl></div>
          {onStart&&equip.status==="Available"&&<Button icon={Nfc} full disabled={!canStart} onClick={()=>{onStart(equip);onClose();}}>
            {canStart?"Start session":"Another session is active"}</Button>}
        </div>}
        {tab==="checks"&&<div style={{animation:`fadeRise .3s ${EASE}`}}>
          {history.length===0?<Empty icon={History} title="No inspections yet" body="This asset has not been checked in the current record window."/>
          :<div className="space-y-2.5">{history.slice().reverse().map(h=>{ const pass=h.answers.every(Boolean);
            return <div key={h.id} className="p-3.5 rounded-xl" style={{background:pass?C.canvas:C.red50,border:`1px solid ${pass?C.line:"#F5C6C0"}`}}>
              <div className="flex justify-between items-center mb-1.5"><span style={{fontSize:13,fontWeight:600,color:C.ink}}>{fmtDate(h.date)}</span>
                <span className="inline-flex items-center gap-1" style={{fontSize:11.5,fontWeight:700,color:pass?C.green:C.red}}>{pass?<CheckCircle2 size={12}/>:<XCircle size={12}/>}{pass?"Passed":"Fault"}</span></div>
              <p className="mb-1.5" style={{fontSize:11.5,color:C.faint}}>{h.by}</p>
              {!pass&&h.answers.map((a,i)=>!a&&<p key={i} style={{fontSize:12,color:C.red}}>· {qs[i]}</p>)}
              {h.comment&&<p className="mt-1.5" style={{fontSize:12.5,color:C.ink2,lineHeight:1.5}}>{h.comment}</p>}
            </div>; })}</div>}
        </div>}
        {tab==="tickets"&&<div style={{animation:`fadeRise .3s ${EASE}`}}>
          {eqTickets.length===0?<Empty icon={Wrench} title="No tickets raised" body="This asset has no maintenance history in the current period."/>
          :<div className="space-y-2.5">{eqTickets.map(t=><div key={t.id} className="p-3.5 rounded-xl" style={{border:`1px solid ${C.line}`}}>
            <div className="flex items-center gap-2 mb-1.5"><Tag tone="blue">{t.id}</Tag><Priority value={t.priority}/></div>
            <p style={{fontSize:13.5,fontWeight:600,color:C.ink}}>{t.problem}</p>
            <p className="mt-1" style={{fontSize:12,color:C.muted}}>{t.status} · {fmtDate(t.date)}</p></div>)}</div>}
        </div>}
      </div>
    </div>
  </div>;
}

/* ═══ TOASTS ═══ */
function Toasts({items,onDismiss}){
  const tones={success:[C.green,CheckCircle2],error:[C.red,XCircle],info:[C.blue,Info]};
  return <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2">
    {items.map(t=>{ const [col,Icon]=tones[t.tone]||tones.info;
      return <div key={t.id} className="flex items-center gap-2.5 pl-3.5 pr-2.5 py-2.5 rounded-xl"
        style={{background:C.tip,boxShadow:E.e4,animation:`toastIn .34s ${EASE}`,minWidth:260}}>
        <Icon size={17} style={{color:col}} className="shrink-0"/>
        <span className="flex-1" style={{fontSize:13,color:"#fff",fontWeight:500}}>{t.msg}</span>
        <button onClick={()=>onDismiss(t.id)} className="p-1 rounded" style={{color:"rgba(255,255,255,.5)"}}><X size={13}/></button>
      </div>; })}
  </div>;
}

/* ═══════════════════════════════════════════════════════════
   ROOT APP — wired to real API
   ═══════════════════════════════════════════════════════════ */
export default function App(){
  const [authed,setAuthed]=useState(!!getToken());
  const [user,setUser]=useState(null);
  const [page,setPage]=useState("dashboard");
  const [,setPrefsVersion]=useState(0);
  useEffect(()=>{ const h=()=>{ applyPrefs(); setPrefsVersion(v=>v+1); }; window.addEventListener("dris-prefs",h); return ()=>window.removeEventListener("dris-prefs",h); },[]);
  const [navOpen,setNavOpen]=useState(false);
  const [collapsed,setCollapsed]=useState(false);
  const [loading,setLoading]=useState(false);
  const [bootstrapping,setBootstrapping]=useState(!!getToken());

  const [equipment,setEquipment]=useState([]);
  const [tickets,setTickets]=useState([]);
  const [inspections,setInspections]=useState([]);
  const [activity,setActivity]=useState([]);
  const [users,setUsers]=useState([]);
  const [session,setSession]=useState(null);

  const [nfcFor,setNfcFor]=useState(null);
  const [nfcViaTag,setNfcViaTag]=useState(false);
  const [scan,setScan]=useState(null); // {equipId, token, exp} after a real tag scan
  const [scanPrompt,setScanPrompt]=useState(null); // {eq, action}
  const [inspectFor,setInspectFor]=useState(null);
  const [ticketOpen,setTicketOpen]=useState(false);
  const [addUserOpen,setAddUserOpen]=useState(false);
  const [drawer,setDrawer]=useState(null);
  const [palette,setPalette]=useState(false);
  const [toasts,setToasts]=useState([]);

  const say=useCallback((msg,tone="success")=>{
    const id=Date.now()+Math.random();
    setToasts(t=>[...t,{id,msg,tone}]);
    setTimeout(()=>setToasts(t=>t.filter(x=>x.id!==id)),3600);
  },[]);
  const dismiss=id=>setToasts(t=>t.filter(x=>x.id!==id));

  // Restore session from token on first load
  useEffect(()=>{
    if(!getToken()){ setBootstrapping(false); return; }
    api.me().then(data=>{ setUser(data.user); setAuthed(true); }).catch(()=>{ clearToken(); setAuthed(false); }).finally(()=>setBootstrapping(false));
  },[]);

  // Load all data whenever page changes or after login
  const loadData=useCallback(async(currentUser)=>{
    if(!currentUser) return;
    setLoading(true);
    try{
      const [eqRes,insRes,tkRes,actRes,sesRes]=await Promise.allSettled([
        api.equipment(),api.inspections(),api.tickets(),api.activity(),api.session()
      ]);
      if(eqRes.status==="fulfilled") setEquipment(eqRes.value.equipment||[]);
      if(insRes.status==="fulfilled") setInspections(insRes.value.inspections||[]);
      if(tkRes.status==="fulfilled") setTickets(tkRes.value.tickets||[]);
      if(actRes.status==="fulfilled") setActivity(actRes.value.activity||[]);
      if(sesRes.status==="fulfilled") setSession(sesRes.value.session||null);
      // Users only for manager+
      if(canManageUsers(currentUser)){
        const uRes=await api.users().catch(()=>null);
        if(uRes) setUsers(uRes.users||[]);
      }
    }finally{ setLoading(false); }
  },[]);

  useEffect(()=>{ if(authed&&user) loadData(user); },[authed,user,page]);

  // Cmd+K palette
  useEffect(()=>{
    const h=e=>{ if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){ e.preventDefault(); setPalette(true); } };
    window.addEventListener("keydown",h); return ()=>window.removeEventListener("keydown",h);
  },[]);

  const handleSignIn=async(username,password)=>{
    const data=await api.login(username,password);
    setToken(data.token); setUser(data.user); setAuthed(true);
  };
  const handlePasskey=async()=>{
    const data=await loginWithPasskey();
    setToken(data.token); setUser(data.user); setAuthed(true);
  };
  const handleLogout=()=>{ setUsers([]); setActivity([]); setPage("dashboard"); setAddUserOpen(false); clearToken(); setUser(null); setAuthed(false); setEquipment([]); setTickets([]); setInspections([]); setSession(null); };

  const hasScan=eq=>!!(eq&&scan&&scan.equipId===eq.id&&Date.now()<scan.exp);
  // Scanned equipment tag: the server checks the code; same permission rules as the Start button.
  useEffect(()=>{
    if(!user||loading||!equipment.length) return;
    let code=null; try{ code=sessionStorage.getItem(TAG_KEY); }catch{}
    if(!code) return;
    try{ sessionStorage.removeItem(TAG_KEY); }catch{}
    api.scanTag(code).then(({equipId,scanToken})=>{
      const eq=equipment.find(e=>e.id===equipId);
      if(!eq){ say("This tag is not linked to any equipment.","error"); return; }
      setScan({equipId,token:scanToken,exp:Date.now()+SCAN_MS}); setScanPrompt(null);
      if(!canInspect(user)){ setDrawer(eq); return; }
      setNfcViaTag(true); setNfcFor(eq);
    }).catch(e=>say(e.message,"error"));
  },[user,loading,equipment,say]);
  const beginInspect=eq=>{ if(eq.tagRequired&&!hasScan(eq)){ setScanPrompt({eq,action:"inspection"}); return; } setInspectFor(eq); };

  const startSession=eq=>{ if(session){say("End your current session before starting another.","error");return;}
    if(eq.tagRequired&&!hasScan(eq)){ setScanPrompt({eq,action:"session"}); return; }
    setNfcViaTag(hasScan(eq)); setNfcFor(eq); };
  const confirmSession=async()=>{
    const eq=nfcFor;
    try{
      await api.startSession(eq.id,hasScan(eq)?scan.token:undefined);
      setSession({equipId:eq.id});
      setEquipment(l=>l.map(e=>e.id===eq.id?{...e,status:"In Use",user:user.name}:e));
      setNfcFor(null); say(`Session started on ${eq.name}.`);
      await api.activity().then(r=>setActivity(r.activity||[]));
    }catch(e){ say(e.message,"error"); }
  };
  const endSession=async()=>{
    if(!session) return;
    const eq=equipment.find(e=>e.id===session.equipId);
    try{
      await api.endSession();
      setEquipment(l=>l.map(e=>e.id===session.equipId?{...e,status:"Available",user:null}:e));
      setSession(null); say(`Session ended on ${eq?.name}.`);
      await api.activity().then(r=>setActivity(r.activity||[]));
    }catch(e){ say(e.message,"error"); }
  };
  const submitInspection=async(eq,answers,comment)=>{
    try{
      const res=await api.submitInspection(eq.id,answers,comment,hasScan(eq)?scan.token:undefined);
      const newInsp=res.inspection;
      setInspections(l=>[newInsp,...l]);
      setEquipment(l=>l.map(e=>e.id===eq.id?{...e,lastInspection:todayStr()}:e));
      setInspectFor(null);
      say(newInsp.flagged?`Fault reported on ${eq.name}. A supervisor will review it.`:`${eq.name} passed all checks.`,newInsp.flagged?"error":"success");
      await api.activity().then(r=>setActivity(r.activity||[]));
    }catch(e){ say(e.message,"error"); }
  };
  const submitTicket=async(f)=>{
    try{
      const res=await api.createTicket(f);
      setTickets(l=>[res.ticket,...l]); setTicketOpen(false);
      say(`Ticket ${res.ticket.id} submitted to Biomedical Engineering.`);
      await api.activity().then(r=>setActivity(r.activity||[]));
    }catch(e){ say(e.message,"error"); }
  };
  const addComment=async(id,body)=>{
    try{
      await api.commentTicket(id,body);
      setTickets(l=>l.map(t=>t.id===id?{...t,comments:[...t.comments,{by:user.name,at:"now",text:body}]}:t));
    }catch(e){ say(e.message,"error"); }
  };

  const counts={
    inspection:equipment.filter(e=>e.lastInspection!==todayStr()&&e.status!=="Offline").length,
    tickets:tickets.filter(t=>t.status!=="Closed").length,
  };
  const visibleNav=NAV.filter(n=>user&&(n.key==="users"?canManageUsers(user):atLeast(user,n.min)));

  if(bootstrapping) return <div className="min-h-screen flex items-center justify-center" style={{background:C.canvas,fontFamily:sans}}>
    <div className="flex flex-col items-center gap-4">
      <BrandMark size={52}/><div style={{fontSize:14,color:C.muted}}>Loading DRIS…</div></div></div>;

  if(!authed||!user) return <LoginPage onSignIn={handleSignIn} onPasskey={handlePasskey}/>;

  return <>
    <div className="flex h-screen overflow-hidden" style={{background:C.canvas,fontFamily:sans,color:C.ink}}>
      <Sidebar page={page} setPage={setPage} user={user} open={navOpen} setOpen={setNavOpen}
        counts={counts} collapsed={collapsed} setCollapsed={setCollapsed}/>
      <div className="flex-1 flex flex-col overflow-hidden">
        <Topbar user={user} setUser={setUser} session={session} equipment={equipment} tickets={tickets} setPage={setPage}
          onEndSession={endSession} onMenu={()=>setNavOpen(true)} page={page}
          onSearch={()=>setPalette(true)} onLogout={handleLogout}/>
        <main key={page} className="flex-1 overflow-y-auto px-4 lg:px-6 py-5 lg:py-6" style={{animation:`fadeRise .38s ${EASE}`,zoom:ZOOM}}>
          {page==="dashboard"&&<Dashboard equipment={equipment} tickets={tickets} activity={activity} user={user} session={session} onOpen={setDrawer} onStart={canInspect(user)?startSession:null} loading={loading} setPage={setPage}/>}
          {LOCKED_PAGES.includes(page)&&!canUseAssets(user)?<Card><Empty icon={Lock} title="This page is locked" body="Rooms, portables, daily inspection and maintenance open once NFC tags are installed."/></Card>:<>
          {page==="portable"&&<EquipmentPage kind="Portable" equipment={equipment} session={session} onOpen={setDrawer} onStart={canInspect(user)?startSession:null} loading={loading}/>}
          {page==="rooms"&&<EquipmentPage kind="Room" equipment={equipment} session={session} onOpen={setDrawer} onStart={canInspect(user)?startSession:null} loading={loading}/>}
          {page==="inspection"&&<InspectionPage equipment={equipment} inspections={inspections} user={user} onInspect={canInspect(user)?beginInspect:null} loading={loading}/>}
          {page==="distribution"&&<Distribution C={C} equipment={equipment} canEdit={canManageUsers(user)} onMoved={(id,loc)=>setEquipment(l=>l.map(e=>e.id===id?{...e,dept:loc}:e))}/>}
          {page==="tickets"&&<TicketsPage tickets={tickets} equipment={equipment} user={user} onCreate={()=>setTicketOpen(true)} onComment={addComment} onPhoto={(id,pid)=>setTickets(l=>l.map(t=>t.id===id?{...t,photos:[...(t.photos||[]),pid]}:t))} loading={loading}/>}</>}
          {page==="reports"&&<ReportsPage equipment={equipment} tickets={tickets} user={user} loading={loading}/>}
          {page==="leaves"&&<Leaves user={user}/>}
          {page==="users"&&canManageUsers(user)&&<UsersPage users={users} current={user} loading={loading} onAdd={()=>setAddUserOpen(true)} onUpdated={u=>setUsers(rows=>rows.map(r=>r.id===u.id?u:r))}/>}
          {page==="settings"&&<SettingsPage user={user}/>}
        </main>
      </div>
    </div>
    <CommandPalette open={palette} onClose={()=>setPalette(false)} equipment={equipment} tickets={tickets} onGo={p=>{setPage(p);setPalette(false);}} onOpenEquip={e=>{setDrawer(e);setPalette(false);}} nav={visibleNav}/>
    <NfcModal open={!!nfcFor} equip={nfcFor} user={user} viaTag={nfcViaTag} canActivate={!nfcViaTag||(!session&&nfcFor?.status==="Available")}
      onInspect={nfcViaTag?()=>{const eq=nfcFor;setNfcFor(null);setNfcViaTag(false);setInspectFor(eq);}:null}
      onClose={()=>{setNfcFor(null);setNfcViaTag(false);}} onConfirm={confirmSession}/>
    <ScanPrompt equip={scanPrompt?.eq} action={scanPrompt?.action} onClose={()=>setScanPrompt(null)}/>
    <InspectionModal open={!!inspectFor} equip={inspectFor} user={user} onClose={()=>setInspectFor(null)} onSubmit={submitInspection}/>
    <TicketModal open={ticketOpen} equipment={equipment} user={user} onClose={()=>setTicketOpen(false)} onSubmit={submitTicket}/>
    <EquipmentDrawer equip={drawer} inspections={inspections} tickets={tickets} onClose={()=>setDrawer(null)} onStart={user&&canInspect(user)?startSession:null} canStart={!session}/>
    {addUserOpen&&canManageUsers(user)&&<AddUser current={user} onClose={()=>setAddUserOpen(false)} onCreated={created=>{setUsers(rows=>[...rows,created]);setAddUserOpen(false);say("User created. They can now sign in and request leave.");}}/>}
    <Toasts items={toasts} onDismiss={dismiss}/>
  </>;
}
