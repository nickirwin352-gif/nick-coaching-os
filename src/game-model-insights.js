import {GAME_PHASES,GAME_MODEL_PRINCIPLES,phaseById,principleById,normaliseGameModelPlan} from './game-model-core.js?v=personal-model-1';

export function sessionGameModel(session={}){
  const planned=normaliseGameModelPlan(session.gameModelPlan||{});
  const reviewed=normaliseGameModelPlan(session.review?.gameModelV2||{});
  const principle=principleById(planned.primaryPrincipleId||reviewed.primaryPrincipleId);
  const phase=phaseById(planned.gamePhase||reviewed.gamePhase||principle?.phaseId);
  const validPrinciple=principle&&(!phase||principle.phaseIds.includes(phase.id))?principle:null;
  return {phaseId:phase?.id||'',principleId:validPrinciple?.id||'',
    phase:phase?.label||'',principle:validPrinciple?.message||''};
}
export function sessionRatingOutOfTen(session={}){
  const value=Number(session.review?.rating??session.rating);
  if(!Number.isFinite(value)||value<=0)return null;
  const scale=session.review?.scale===10||value>5?10:5;
  return Math.max(0,Math.min(10,scale===5?value*2:value));
}
function drillIds(session={}){
  const drills=session.drills||session.practiceIds||[];
  return Array.isArray(drills)?[...new Set(drills.map(p=>typeof p==='string'?p:p?.practiceId||p?.id).filter(Boolean))]:[];
}
function hasReview(session={}){
  const r=session.review||{};
  return Boolean(r.reviewedAt||r.worked||r.didntWork||r.repeat||r.changeNext||
    r.learning?.nextAction||(Array.isArray(r.practices)&&r.practices.length));
}
export function selectInsightsSessions(sessions=[],{rangeWeeks=8,team='',now=new Date()}={}){
  const cutoff=Number(rangeWeeks)>=9999?null:new Date(new Date(now).getTime()-Number(rangeWeeks||8)*7*86400000);
  const query=String(team||'').trim().toLowerCase();
  return (Array.isArray(sessions)?sessions:[]).filter(session=>{
    if(query&&!String(session.team||'').toLowerCase().includes(query))return false;
    if(cutoff){
      const when=Date.parse(String(session.date||''));
      if(!Number.isFinite(when)||when<cutoff.getTime())return false;
    }
    return true;
  });
}
export function analyseGameModelInsights(sessions=[],practices=[],filters={}){
  const chosen=selectInsightsSessions(sessions,filters);
  const phases=GAME_PHASES.map(phase=>({...phase,count:0,reviewed:0,ratingTotal:0,ratingCount:0,lastDate:''}));
  const principles=GAME_MODEL_PRINCIPLES.map(p=>({...p,count:0,reviewed:0,ratingTotal:0,ratingCount:0,lastDate:''}));
  const phaseMap=new Map(phases.map(p=>[p.id,p]));
  const principleMap=new Map(principles.map(p=>[p.id,p]));
  const matrix=Object.fromEntries(phases.map(p=>[p.id,{}]));
  const practiceCount=new Map(), practiceMap=new Map((practices||[]).map(p=>[String(p.id),p.name||p.id]));
  let unassigned=0,missingPrinciple=0,reviewed=0,ratingCount=0,ratingTotal=0;
  let latestCarry=null,latestReview=null;
  for(const session of chosen){
    const identity=sessionGameModel(session);
    const phase=phaseMap.get(identity.phaseId),principle=principleMap.get(identity.principleId);
    const rating=sessionRatingOutOfTen(session),isReviewed=hasReview(session);
    const date=String(session.date||'');
    if(!phase)unassigned++;
    else{
      phase.count++;if(isReviewed)phase.reviewed++;
      if(rating!==null){phase.ratingCount++;phase.ratingTotal+=rating;}
      if(date>phase.lastDate)phase.lastDate=date;
      if(!principle)missingPrinciple++;
    }
    if(principle){
      principle.count++;if(isReviewed)principle.reviewed++;
      if(rating!==null){principle.ratingCount++;principle.ratingTotal+=rating;}
      if(date>principle.lastDate)principle.lastDate=date;
      if(phase)matrix[phase.id][principle.id]=(matrix[phase.id][principle.id]||0)+1;
    }
    if(isReviewed){
      reviewed++;
      const sortDate=String(session.review?.reviewedAt||session.date||'');
      if(!latestReview||sortDate>latestReview.sortDate)
        latestReview={session,date,sortDate,identity};
    }
    if(rating!==null){ratingCount++;ratingTotal+=rating;}
    const review=session.review||{};
    const note=String(review.changeNext||review.learning?.nextAction||review.repeat||
      review.worked||session.reflect||'').trim();
    if(note){
      const sortDate=String(review.reviewedAt||session.date||'');
      if(!latestCarry||sortDate>latestCarry.sortDate)
        latestCarry={note,date,sortDate,identity,sessionId:session.id||''};
    }
    for(const id of drillIds(session)){
      const key=String(id);
      practiceCount.set(key,(practiceCount.get(key)||0)+1);
    }
  }
  const reused=[...practiceCount].sort((a,b)=>b[1]-a[1]).slice(0,1)
    .map(([id,count])=>({id,name:practiceMap.get(id)||id,count}))[0]||null;
  const leastPhase=[...phases].sort((a,b)=>a.count-b.count)[0]||null;
  const leastPrinciple=[...principles].sort((a,b)=>a.count-b.count)[0]||null;
  return {
    sessions:chosen,total:chosen.length,modelled:chosen.length-unassigned,
    complete:chosen.length-unassigned-missingPrinciple,unassigned,missingPrinciple,
    reviewed,unreviewed:chosen.length-reviewed,ratingCount,
    averageRating:ratingCount?ratingTotal/ratingCount:null,
    phases,principles,matrix,latestCarry,latestReview,reused,leastPhase,leastPrinciple
  };
}
