import {analyseGameModelInsights} from './game-model-insights.js';

const STYLE_ID='nickGameModelInsightsStyles';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const dateLabel=value=>{
 if(!value)return 'Not yet coached';
 const date=new Date(String(value)+'T12:00:00');
 return Number.isNaN(date.getTime())?String(value):date.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
};
const plural=(count,word)=>count+' '+word+(count===1?'':'s');
function style(){
 if(document.getElementById(STYLE_ID))return;
 const element=document.createElement('style');element.id=STYLE_ID;
 element.textContent=[
 '.gmInsightsIntro{margin:5px 0 13px;max-width:72ch;line-height:1.6}',
 '.gmInsightsStats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}',
 '.gmInsightsMetric{padding:13px;border:1px solid var(--border,#304258);border-radius:13px;background:rgba(11,27,39,.68)}',
 '.gmInsightsMetric strong{display:block;font-size:24px;line-height:1.25;color:var(--text,#e5f2fa);margin-top:5px}',
 '.gmInsightsMetric .small{display:block;font-size:11px;line-height:1.4}',
 '.gmInsightsHeading{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:22px 0 10px}',
 '.gmInsightsHeading h3{margin:0;font-size:18px}',
 '.gmInsightsHeading .small{font-size:11px}',
 '.gmPhasesGrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
 '.gmPhaseCard{padding:14px;border-radius:14px;border:1px solid var(--border,#304258);background:rgba(14,29,45,.64);min-width:0}',
 '.gmPhaseHead{display:flex;justify-content:space-between;gap:8px;align-items:center;font-weight:800;font-size:14px}',
 '.gmPhaseCount{color:#99f6d0;font-size:23px;font-weight:850;font-variant-numeric:tabular-nums}',
 '.gmMeter{height:7px;background:rgba(148,163,184,.16);border-radius:99px;overflow:hidden;margin:11px 0}',
 '.gmMeterFill{height:100%;background:linear-gradient(90deg,#2ebd8e,#86e9bf);border-radius:99px}',
 '.gmPhaseMeta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--text-dim,#a2b2c5)}',
 '.gmPrinciples{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}',
 '.gmPrincipleCard{padding:12px;border-radius:12px;border:1px solid var(--border,#304258);background:rgba(14,29,45,.45);min-width:0}',
 '.gmPrincipleCard h4{margin:4px 0 5px;font-size:14px;line-height:1.35}',
 '.gmPrincipleCard .gmPhaseLabel{font-size:10px;color:#89dec5;font-weight:800;letter-spacing:.035em;text-transform:uppercase}',
 '.gmPrincipleStat{display:flex;justify-content:space-between;align-items:center;gap:8px;color:var(--text-dim,#a2b2c5);font-size:11px}',
 '.gmPrincipleStat strong{color:var(--text,#e7f1f8);font-size:17px}',
 '.gmInsightsBottom{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px;margin-top:14px}',
 '.gmInsightPanel{padding:16px;border:1px solid var(--border,#304258);border-radius:14px;background:rgba(11,27,39,.58);min-width:0}',
 '.gmInsightPanel h3{font-size:15px;margin:0 0 9px}.gmInsightPanel p{font-size:13px;line-height:1.55;margin:6px 0;overflow-wrap:anywhere}',
 '.gmInsightPanel .small{font-size:11px;color:var(--text-dim,#a2b2c5)}',
 '.gmUnassignedNote{margin:15px 0 0;padding:12px 14px;border:1px solid var(--border,#304258);border-radius:12px;font-size:12px;line-height:1.55;color:var(--text-dim,#a2b2c5)}',
 '.gmInsightsNoData{padding:15px;border:1px dashed var(--border,#304258);border-radius:12px;line-height:1.5}',
 '@media(max-width:850px){.gmInsightsStats{grid-template-columns:repeat(2,minmax(0,1fr))}.gmPrinciples{grid-template-columns:repeat(2,minmax(0,1fr))}}',
 '@media(max-width:560px){.gmPhasesGrid,.gmInsightsBottom,.gmPrinciples{grid-template-columns:1fr}.gmInsightsStats{gap:7px}.gmInsightsMetric{padding:10px}.gmInsightsMetric strong{font-size:21px}}'
 ].join('');
 document.head.appendChild(element);
}
function meter(count,max){
 const width=max>0?Math.round(count/max*100):0;
 return '<div class="gmMeter" role="img" aria-label="'+esc(count)+' sessions out of '+esc(max)+'"><div class="gmMeterFill" style="width:'+width+'%"></div></div>';
}
function metric(label,value,detail){
 return '<div class="gmInsightsMetric"><span class="small">'+esc(label)+'</span><strong>'+esc(value)+'</strong><span class="small">'+esc(detail)+'</span></div>';
}
export function renderGameModelInsights(db={},filters={}){
 const host=document.getElementById('dashboardContent');
 if(!host)return null;
 style();
 const stats=analyseGameModelInsights(db.sessions||[],db.practices||[],filters);
 const bestPrinciple=[...stats.principles].sort((a,b)=>b.count-a.count)[0];
 const maxPhase=Math.max(1,...stats.phases.map(p=>p.count));
 const maxPrinciple=Math.max(1,...stats.principles.map(p=>p.count));
 const rated=stats.averageRating===null?'—':stats.averageRating.toFixed(1)+'/10';
 const summary=[
  '<div class="gmInsightsStats">',
  metric('Sessions in range',stats.total,'Across your selected dates and team'),
  metric('Phase recorded',stats.modelled,plural(stats.total,'session')+' total'),
  metric('Main principle recorded',stats.complete,'Not inferred from old themes'),
  metric('Sessions reviewed',stats.reviewed,plural(stats.unreviewed,'session')+' not reviewed'),
  metric('Average session score',rated,plural(stats.ratingCount,'rated session')+' · adjusted to /10'),
  metric('Most coached principle',bestPrinciple?.count?bestPrinciple.message:'—',bestPrinciple?.count?plural(bestPrinciple.count,'session'):'No tagged sessions'),
  '</div>'
 ].join('');
 const phases=[
  '<div class="gmInsightsHeading"><h3>Four-phase coverage</h3><span class="small">Sessions by recorded game phase</span></div>',
  '<div class="gmPhasesGrid">',
  ...stats.phases.map(phase=>[
   '<article class="gmPhaseCard"><div class="gmPhaseHead"><span>',esc(phase.label),'</span><span class="gmPhaseCount">',phase.count,'</span></div>',
   meter(phase.count,maxPhase),
   '<div class="gmPhaseMeta"><span>',plural(phase.reviewed,'reviewed'),'</span><span>Last: ',esc(dateLabel(phase.lastDate)),'</span></div></article>'
  ].join('')),
  '</div>'
 ].join('');
 const principles=[
  '<div class="gmInsightsHeading"><h3>Main-principle coverage</h3><span class="small">Nine principles · primary focus only</span></div>',
  '<div class="gmPrinciples">',
  ...stats.principles.map(principle=>[
    '<article class="gmPrincipleCard"><span class="gmPhaseLabel">',
    esc((principle.phaseIds||[principle.phaseId]).map(id=>stats.phases.find(p=>p.id===id)?.label).filter(Boolean).join(' · ')||'Phase not recorded'),
    '</span><h4>',esc(principle.message),'</h4>',
    '<div class="gmPrincipleStat"><span>Sessions</span><strong>',principle.count,'</strong></div>',
    meter(principle.count,maxPrinciple),
    '<div class="gmPrincipleStat"><span>',plural(principle.reviewed,'review'),
    '</span><span>',principle.ratingCount?(principle.ratingTotal/principle.ratingCount).toFixed(1)+'/10':'No rating','</span></div>',
    '<div class="small" style="margin-top:7px">Last coached: ',esc(dateLabel(principle.lastDate)),'</div></article>'
  ].join('')),
  '</div>'
 ].join('');
 const carry=stats.latestCarry;
 const carryMarkup=carry?[
  '<p class="small">',esc(carry.date?dateLabel(carry.date):'Latest recorded note'),' · ',
  esc([carry.identity.phase,carry.identity.principle].filter(Boolean).join(' · ')||'Model not recorded'),'</p>',
  '<p>',esc(carry.note),'</p>'
 ].join(''):'<p>No review notes in this range yet. Your next session review can be carried into the next plan here.</p>';
 const nextPhase=stats.modelled>0?stats.leastPhase:null;
 const focus=nextPhase?[
  '<p><b>Least-covered phase:</b> ',esc(nextPhase.label),' (',plural(nextPhase.count,'session'),').</p>',
  '<p>Consider whether the balance reflects your current coaching priorities. Low coverage is a prompt to review, not necessarily a problem.</p>'
 ].join(''):'<p>Record a game phase and main principle when planning or reviewing a session to see your coaching coverage here.</p>';
 const reuse=stats.reused&&stats.reused.count>1?[
  '<p><b>',esc(stats.reused.name),'</b> appears in ',plural(stats.reused.count,'session'),'.</p>',
  '<p>Check its past reviews before reusing it, and decide whether to keep or change the constraints.</p>'
 ].join(''):'<p>No practice has been repeated across multiple sessions in this range.</p>';
 const bottom=[
  '<div class="gmInsightsHeading"><h3>Turn review into the next session</h3><span class="small">Practical coaching reminders</span></div>',
  '<div class="gmInsightsBottom">',
  '<section class="gmInsightPanel"><h3>Carry-forward review note</h3>',carryMarkup,'</section>',
  '<section class="gmInsightPanel"><h3>Coverage to consider next</h3>',focus,'</section>',
  '<section class="gmInsightPanel"><h3>Practice reuse</h3>',reuse,'</section>',
  '<section class="gmInsightPanel"><h3>Review progress</h3><p><b>',plural(stats.reviewed,'session'),' reviewed</b> out of ',plural(stats.total,'session'),'.</p>',
  '<p>',stats.unreviewed?plural(stats.unreviewed,'session')+' still without a saved review.':'Every session in this range has review evidence.','</p></section>',
  '</div>'
 ].join('');
 const missing=stats.unassigned+stats.missingPrinciple;
 const note=missing?[
  '<div class="gmUnassignedNote"><b>Older sessions not fully classified:</b> ',
  stats.unassigned?plural(stats.unassigned,'session')+' without a recorded game phase. ':'',
  stats.missingPrinciple?plural(stats.missingPrinciple,'session')+' with a phase but no valid main principle. ':'',
  'These remain in the total and review statistics, but are not guessed from old themes such as Core Passing Activations. ',
  'Update their game-model details when you revisit them.</div>'
 ].join(''):'';
 host.innerHTML=stats.total
  ?summary+phases+principles+bottom+note
  :'<div class="gmInsightsNoData">No saved sessions match this date range and team. Try <b>All time</b> or clear the team filter to see your phase and principle history.</div>';
 return stats;
}
if(typeof window!=='undefined'&&typeof document!=='undefined'){
 window.NickGameModelInsights={render:renderGameModelInsights};
 const refresh=()=>{if(document.getElementById('dashboardContent'))window.renderDashboard?.();};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refresh,{once:true});
 else refresh();
}
