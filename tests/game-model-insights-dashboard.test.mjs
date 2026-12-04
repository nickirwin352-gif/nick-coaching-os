import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sessionGameModel,sessionRatingOutOfTen,selectInsightsSessions,analyseGameModelInsights} from '../src/game-model-insights.js';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const model=(date,phase,principle,more={})=>({
  date,team:'Under 16',theme:'Core Passing Activations',
  gameModelPlan:{gamePhase:phase,primaryPrincipleId:principle},
  ...more
});

test('Insights counts recorded phases and primary principles, not legacy session themes',()=>{
 const sessions=[
  model('2026-11-11','in-possession','arrive-affect-away'),
  model('2026-11-12','in-possession','arrive-affect-away'),
  model('2026-11-13','defensive-transition','react-recover-reconnect'),
  {date:'2026-11-14',theme:'Core Passing Activations'}
 ];
 const stats=analyseGameModelInsights(sessions,[],{rangeWeeks:9999});
 assert.equal(stats.total,4);
 assert.equal(stats.unassigned,1);
 assert.equal(stats.modelled,3);
 assert.equal(stats.complete,3);
 assert.equal(stats.phases.find(x=>x.id==='in-possession').count,2);
 assert.equal(stats.phases.find(x=>x.id==='defensive-transition').count,1);
 assert.equal(stats.principles.find(x=>x.id==='arrive-affect-away').count,2);
 assert.equal(stats.principles.find(x=>x.id==='react-recover-reconnect').count,1);
 assert.equal(stats.principles.find(x=>x.id==='screen-shuffle-squeeze').count,0);
});
test('Old reviewed sessions recover their phase/principle from saved review, not theme',()=>{
 const session={theme:'Defending',date:'2026-10-10',review:{gameModelV2:{gamePhase:'out-of-possession',primaryPrincipleId:'screen-shuffle-squeeze'},worked:'Stayed compact'}};
 assert.deepEqual(sessionGameModel(session),{phaseId:'out-of-possession',principleId:'screen-shuffle-squeeze',
   phase:'Out of Possession',principle:'Screen, Shuffle, Squeeze'});
 assert.equal(analyseGameModelInsights([session],[],{rangeWeeks:9999}).complete,1);
});
test('Partially classified and conflicting sessions cannot create false principle coverage',()=>{
 const phases=[
  model('2026-10-10','out-of-possession',''),
  model('2026-10-11','in-possession','react-recover-reconnect'),
  model('2026-10-12','','see-send-sprint')
 ];
 const stats=analyseGameModelInsights(phases,[],{rangeWeeks:9999});
 assert.equal(stats.modelled,3);
 assert.equal(stats.missingPrinciple,2);
 assert.equal(stats.complete,1);
 assert.equal(sessionGameModel(phases[2]).phaseId,'attacking-transition');
 assert.equal(stats.principles.find(x=>x.id==='react-recover-reconnect').count,0);
});
test('Multi-phase Stretch, Supply, Strike counts only for the explicitly coached phase',()=>{
 const stats=analyseGameModelInsights([
  model('2026-10-10','in-possession','stretch-supply-strike'),
  model('2026-10-11','attacking-transition','stretch-supply-strike')
 ],[],{rangeWeeks:9999});
 assert.equal(stats.principles.find(x=>x.id==='stretch-supply-strike').count,2);
 assert.equal(stats.matrix['in-possession']['stretch-supply-strike'],1);
 assert.equal(stats.matrix['attacking-transition']['stretch-supply-strike'],1);
});
test('Range and team filters apply to the same sessions across all insights',()=>{
 const sessions=[
  model('2026-11-20','in-possession','arrive-affect-away'),
  model('2026-10-01','out-of-possession','screen-shuffle-squeeze'),
  model('2026-11-28','defensive-transition','react-recover-reconnect',{team:'Under 18'})
 ];
 const result=selectInsightsSessions(sessions,{rangeWeeks:4,team:'under 16',now:new Date('2026-12-04T13:00:00Z')});
 assert.equal(result.length,1);
 assert.equal(result[0].date,'2026-11-20');
 assert.equal(analyseGameModelInsights(sessions,[],{rangeWeeks:9999}).total,3);
});
test('Legacy 1-5 ratings and current 1-10 ratings are reported on a common /10 scale',()=>{
 const old=model('2026-11-20','in-possession','arrive-affect-away',{rating:4});
 const modern=model('2026-11-21','out-of-possession','screen-shuffle-squeeze',{rating:8,review:{rating:8,scale:10,reviewedAt:'2026-11-21'}});
 assert.equal(sessionRatingOutOfTen(old),8);
 assert.equal(sessionRatingOutOfTen(modern),8);
 const stats=analyseGameModelInsights([old,modern],[],{rangeWeeks:9999});
 assert.equal(stats.averageRating,8);
 assert.equal(stats.reviewed,1);
 assert.equal(stats.ratingCount,2);
});
test('Review carry-forward and repeated drill insight come from saved sessions',()=>{
 const sessions=[
  model('2026-10-14','in-possession','arrive-affect-away',{drills:['p1','p2'],review:{worked:'Early movement',reviewedAt:'2026-10-14'}}),
  model('2026-11-11','out-of-possession','screen-shuffle-squeeze',{drills:['p1'],review:{changeNext:'Protect central space earlier',reviewedAt:'2026-11-12'}})
 ];
 const stats=analyseGameModelInsights(sessions,[{id:'p1',name:'Two-goal pressing game'}],{rangeWeeks:9999});
 assert.equal(stats.reused.name,'Two-goal pressing game');
 assert.equal(stats.reused.count,2);
 assert.equal(stats.latestCarry.note,'Protect central space earlier');
 assert.equal(stats.latestCarry.identity.principle,'Screen, Shuffle, Squeeze');
});
test('Dashboard explicitly renders four phases and main principles and leaves legacy themes unguessed',()=>{
 const html=read('index.html'),ui=read('src/game-model-insights-ui.js');
 assert.match(html,/Four-Phase Game Model Insights/);
 assert.match(html,/Game Model Insights/);
 assert.doesNotMatch(html,/Theme Coverage Dashboard|Strongest rated theme|Most coached<\/b>/);
 assert.match(html,/NickGameModelInsights\?\.render/);
 assert.match(html,/src\/game-model-insights-ui\.js/);
 assert.match(ui,/Four-phase coverage/);
 assert.match(ui,/Main-principle coverage/);
 assert.match(ui,/Carry-forward review note/);
 assert.match(ui,/not guessed from old themes/);
});
