"use strict";
// Read-only badge snapshots; never award or revoke anything.
const GUILD="1353176666171641917";
const ID=/^\d{17,20}$/;
function config(env){
  const mode=env.TBB_ARCHIVIST_MODE||"off";
  if(mode==="off")return null;
  if(!["pilot","live"].includes(mode))throw new Error("Invalid mode");
  const endpoint=new URL(env.TBB_ARCHIVIST_ENDPOINT||"");
  if(endpoint.protocol!=="https:"||endpoint.username||endpoint.password)throw new Error("HTTPS endpoint required");
  const secret=env.TBB_ARCHIVIST_SECRET;
  if(!secret||secret.length<32)throw new Error("Missing secret");
  const pilot=mode==="pilot"?env.TBB_SYNC_TEST_DISCORD_ID:null;
  if(mode==="pilot"&&!ID.test(pilot||""))throw new Error("Pilot ID required");
  // Explicit public route to the owner's existing badge originals; no private credentials.
  const base=new URL(env.TBB_ARCHIVIST_ARTWORK_BASE||"");
  if(base.protocol!=="https:"||base.username||base.password||base.search||base.hash)throw new Error("Valid public artwork base required");
  return {endpoint:endpoint.href,secret,pilot,mode,base:base.href.replace(/\/$/,"")+"/"};
}
function badge(row,base){
  const b=row.badge;
  if(!b||typeof b.name!=="string"||!b.name.trim())throw new Error("Missing badge definition");
  let image_url;
  if(typeof b.imageUrl!=="string"||!b.imageUrl)throw new Error("Missing artwork");
  if(/^https:\/\//i.test(b.imageUrl))image_url=b.imageUrl;
  else {
    const m=/^badges[\\/]([^\\/]+)$/.exec(b.imageUrl);
    if(!m||m[1]==="."||m[1]==="..")throw new Error("Unexpected artwork path");
    image_url=new URL(encodeURIComponent(m[1]),base).href;
  }
  const id=String(row._id);
  if(id.length>160||b.name.trim().length>160||String(b.description||"").length>1000||image_url.length>2048)throw new Error("Badge exceeds website limits");
  return {id,name:b.name.trim(),description:b.description||"",image_url,earned_at:row.awardedAt?new Date(row.awardedAt).toISOString():null};
}
async function post(snapshot,cfg,fetcher=fetch){
  const res=await fetcher(cfg.endpoint,{method:"POST",headers:{"Content-Type":"application/json","x-tbb-archivist-secret":cfg.secret},body:JSON.stringify(snapshot),signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw new Error("HTTP "+res.status);
  const {status}=await res.json();
  if(!["accepted","stale","unlinked"].includes(status))throw new Error("Unexpected response");
  return status;
}
let started=false;
function startTbbWebsiteSync(client,{UserBadge,Badge,env=process.env,fetcher=fetch,logger=console}={}){
  if(started)return;
  let cfg;try{cfg=config(env)}catch{logger.error("[TBB archives] Configuration invalid; disabled.");return;}
  if(!cfg)return;
  started=true;
  UserBadge=UserBadge||require("../models/UserBadge");Badge=Badge||require("../models/Badge");
  const seen=new Map();let running=false,pauseUntil=0;
  async function health(state,delivered,unlinked,unchanged,failed){
    try{await post({operation:"heartbeat",guild_id:GUILD,mode:cfg.mode,state,delivered,unlinked,unchanged,failed},cfg,fetcher);}
    catch{logger.warn?.("[TBB sync] Connection heartbeat unavailable.");}
  }
  async function tick(){
    if(running||Date.now()<pauseUntil)return;running=true;
    try{
      const guild=await client.guilds.fetch(GUILD);
      const eligible=new Set();let after;
      if(cfg.pilot){
        const member=await guild.members.fetch({user:cfg.pilot,force:true,cache:false});
        if(!member.user.bot)eligible.add(member.id);
      }else do {
        const page=await guild.members.list({limit:1000,after,cache:false});
        for(const member of page.values())if(!member.user.bot&&(!cfg.pilot||member.id===cfg.pilot))eligible.add(member.id);
        after=page.size===1000?[...page.keys()].sort((a,b)=>BigInt(a)<BigInt(b)?-1:BigInt(a)>BigInt(b)?1:0).at(-1):undefined;
      }while(after);
      const stamp=new Date().toISOString();
      const filter={guildId:GUILD,...(cfg.pilot?{userId:cfg.pilot}:{})};
      const rows=await UserBadge.aggregate([{$match:filter},{$lookup:{from:Badge.collection.name,localField:"badgeId",foreignField:"_id",as:"definitions"}},{$project:{userId:1,awardedAt:1,badge:{$arrayElemAt:["$definitions",0]}}},{$sort:{_id:1}}]);
      const groups=new Map([...eligible].map(id=>[id,[]]));
      for(const row of rows)if(groups.has(row.userId))groups.get(row.userId).push(row);
      let accepted=0,unlinked=0,skipped=0,failed=0;
      const entries=[...groups];
      for(let i=0;i<entries.length;i+=4){
        await Promise.all(entries.slice(i,i+4).map(async ([id,awards])=>{
          try{
            if(!ID.test(id)||awards.length>500)throw new Error("Invalid collection");
            const badges=awards.map(r=>badge(r,cfg.base));
            const key=JSON.stringify(badges);
            if(Buffer.byteLength(key)>500000)throw new Error("Collection too large");
            const old=seen.get(id);
            if(old?.key===key&&Date.now()<old.next){skipped++;return;}
            const status=await post({guild_id:GUILD,discord_id:id,badges,source_updated_at:stamp},cfg,fetcher);
            seen.set(id,{key,next:Date.now()+(status==="unlinked"?300000:900000)});
            if(status==="unlinked")unlinked++;else accepted++;
          }catch(e){failed++;if(/HTTP (401|403|404|429|5\d\d)/.test(e.message))pauseUntil=Date.now()+60000;}
        }));
        if(pauseUntil>Date.now())break;
      }
      await health(failed?"degraded":"ok",accepted,unlinked,skipped,failed);
      logger.log("[TBB archives] delivered="+accepted+" unlinked="+unlinked+" unchanged="+skipped+" failed="+failed);
    }catch{await health("degraded",0,0,0,1);logger.error("[TBB archives] Source or synchronization unavailable; retrying.");pauseUntil=Date.now()+60000;}
    finally{running=false;}
  }
  void tick();const timer=setInterval(tick,60000);timer.unref();
  return ()=>{clearInterval(timer);started=false;};
}
module.exports={startTbbWebsiteSync,config,badge,post};
