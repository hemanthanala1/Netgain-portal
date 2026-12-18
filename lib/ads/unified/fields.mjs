// Aliases match complete normalized headers, never substrings of conversion names.
export const norm = v => String(v ?? '').normalize('NFKC').toLowerCase()
  .replace(/\b(inr|usd|eur|gbp|cad|aud|aed|sgd|jpy)\b/g, '').replace(/%/g,' percent ').replace(/[^a-z0-9]+/g,' ').trim()

export const platforms = {
  meta: ['Meta Ads', /meta ads|facebook|instagram|ad set name|amount spent|thruplays|reporting starts|publisher platform|link clicks/, 'age','placement','ad','linkClicks'],
  google: ['Google Ads', /google ads|search keyword|auction insights|audience segment|click type|search term|ad group|quality score|asset group|avg cpc|impr\b/, 'keyword','term','domain','clickType','assetGroup','product'],
  chatgpt: ['ChatGPT Ads', /chatgpt|openai ads|order created sales|ad event time|conversion event time/,'event','product','device','orders'],
  linkedin: ['LinkedIn Ads', /linkedin|campaign group|job function|job seniority|audience penetration|lead gen form/,'jobTitle','industry','company','seniority','qualifiedLeads'],
  x: ['X Ads', /\bx ads\b|twitter|promoted post|billed engagements|reposts|promoted tweet/,'post','traffic','engagements','reposts'],
  jiohotstar: ['JioHotstar Ads', /jiohotstar|hotstar|jio cinema/,'placement','language','content','device','delivered']
}
export function detect(text) {
  const s=norm(text), hits=Object.keys(platforms).filter(k=>platforms[k][1].test(s))
  const exact=hits.filter(k=>({google:/google ads/,meta:/meta ads|facebook ads/,chatgpt:/chatgpt|openai/,linkedin:/linkedin/,x:/twitter|\bx ads\b/,jiohotstar:/hotstar/})[k].test(s))
  if(exact.length) return exact.length===1 ? exact[0] : null
  const special=hits.filter(k=>!['google','meta'].includes(k))
  if(special.length===1) return special[0]
  if(hits.length>1 && /amount spent|ad set name/.test(s)) return 'meta'
  return hits.length===1 ? hits[0] : null
}
export const fields=Object.create(null)
const aliases=new Map()
function register(unit,aggregation,list){
  for(const entry of list.split(';')){
    const [id,...names]=entry.trim().split('|')
    if(!id) continue
    const label=names[0]||id.replace(/[A-Z]/g,c=>' '+c).replace(/^./,c=>c.toUpperCase())
    fields[id]={id,label,aliases:[label,...names.slice(1)],unit,aggregation,
      type:unit==='text'?'dimension':'metric', dataType:unit==='text'?'string':'number',
      chart:unit==='text'?'table':aggregation==='sum'?'trend / bar':'comparison',
      description:aggregation==='sum'?'Add only within one compatible reporting grain.':aggregation==='unique'?'Distinct audience only at the supplied scope. Never added across rows.':'Source value. Compare within the same definition and period.'}
    for(const name of fields[id].aliases)aliases.set(norm(name),id)
  }
}
register('text','group',[
'account|Account|Account name|Ad account name|Customer name','accountId|Account ID|Customer ID|Ad account ID','campaign|Campaign|Campaign name','campaignId|Campaign ID','group|Ad group|Ad group name|Ad set name|Ad set|Adset name','groupId|Ad group ID|Ad set ID|Adset ID','campaignGroup|Campaign group|Campaign group name','campaignGroupId|Campaign group ID',
'ad|Ad|Ad name','adId|Ad ID','assetId|Asset ID','assetGroup|Asset group|Asset group name','assetGroupId|Asset group ID','creative|Creative name|Creative','creativeId|Creative ID','post|Promoted post ID|Promoted tweet ID|Tweet ID','traffic|Organic or promoted|Organic vs promoted',
'objective|Objective|Campaign objective|Goals','status|Status|Delivery|Campaign status|Delivery status','adStatus|Ad status|Ad state','groupStatus|Ad group status|Ad set status','optimizationGoal','attribution|Attribution setting|Attribution window|Conversion window','buyingType','bidStrategy|Bid strategy|Bidding strategy|Bid strategy type','campaignType','campaignSubtype','format|Ad format|Format','adType','primaryText','headline','description','cta|Call to action|CTA|CTA type','destinationUrl','finalUrl','mobileFinalUrl','finalUrlSuffix','trackingTemplate','parameters|Custom parameters|Custom parameter','sitelinks','callouts','structuredSnippets','performanceLabel|Asset performance label|Performance label',
'date|Date|Day|Reporting date','start|Reporting starts|Reporting start|Start date|Period start|From','end|Reporting ends|Reporting end|End date|Period end|To','campaignStart|Campaign start date|Starts','campaignEnd|Campaign end date|Ends','weekday|Day of week','hour|Hour|Hour of day','currency|Currency|Currency code|Account currency','timezone|Timezone|Account timezone|Time zone|Account time zone','country','region|Region|State','city','location|Location|Geography','age|Age|Age group','gender','parentalStatus','income|Household income','publisher|Publisher platform|Platform','placement','device|Device|Device type','impressionDevice','network|Network|Network with search partners','language','content|Content|Content segment','product|Product ID|Item ID','productTitle','productBrand|Brand|Product brand','productCategory','catalogId|Catalog ID','audience|Audience segment|Audience|Custom audience|Segment|Audience name','segmentId|Segment ID|Audience segment ID','segmentState|Audience segment state','targetingSetting','interests','affinity|Affinity segment','market|In-market segment','jobTitle','jobFunction','seniority|Job seniority|Seniority','company|Company name|Company','industry|Company industry|Industry','companySize',
'keyword|Search keyword|Keyword|Keyword text','keywordId|Keyword ID|Search keyword ID','match|Search keyword match type|Match type|Keyword match type','keywordStatus|Keyword status|Search keyword status','reasons|Search keyword status reasons|Status reasons','term|Search term|Search query','negativeKeyword','expectedCtr|Expected CTR','adRelevance','landingPageExperience','domain|Display URL domain|Competitor domain|Domain','clickType','event|Conversion action|Event name|Conversion event','category|Conversion category|Conversion action category','conversionTime|Conversion time|Conversion event time','adEventTime','indicator|Result indicator|Result type','qualityRanking','engagementRateRanking','conversionRateRanking'
].join(';'))
for(const [word,n] of [['Headline',15],['Description',4],['Path',2]]) for(let i=1;i<=n;i++){
  register('text','group',word.toLowerCase()+i+'|'+word+' '+i+';'+word.toLowerCase()+i+'Position|'+word+' '+i+' position')
}
register('count','sum',[
'impressions|Impressions|Impr.|Imps|Served impressions','clicks|Clicks|Total clicks','allClicks|Clicks (all)|All clicks','linkClicks|Link clicks','outboundClicks','lpv|Landing page views','landingClicks|Landing page clicks','views','results','leads','websiteLeads','formLeads|Instant form leads|On-Facebook leads','qualifiedLeads','registrations|Registrations|Registration completions|Completed registrations','installs|App installs|Installs','appEvents','contentViews|Content views|View content','cart|Adds to cart|Add to cart','wishlist|Adds to wishlist|Add to wishlist','checkout|Checkouts initiated|Initiated checkout','payment|Payment information added|Adds of payment info','purchases','orders|Orders|Orders created','units|Units sold',
'conversions|Conversions|Conv.','allConversions|All conversions|All conv.','viewThrough|View-through conversions|View-through conv.|View through conversions','postClick|Post-click conversions|Click-through conversions','crossDevice|Cross-device conversions|Cross-device conv.','calls|Phone calls|Calls','callConversions|Phone call conversions','newCustomer|New customer conversions|New customers','websiteConversions',
'engagements|Engagements|Total engagements','postEngagements','pageEngagements','reactions|Reactions|Post reactions','comments|Comments|Post comments','shares|Shares|Post shares','saves|Saves|Post saves','likes','pageLikes','follows','unfollows','profileVisits|Profile visits|Instagram profile visits','messages|Messaging conversations started|Conversations started','newContacts|New messaging contacts','replies','interactions','invalidClicks','viewable|Viewable impressions|Active View viewable impressions','earnedActions','paidEngagements','viralEngagements','downloads|Document ad downloads|Document downloads','eventRegistrations','formOpens|Lead generation form opens|Lead gen form opens|Form opens','submissions|Form submissions|Lead gen form submissions','sends','opens','messageClicks','applications|Job applications','billedEngagements','reposts|Reposts|Retweets','cardClicks','appClicks','websiteVisits','starts|Video starts|Video plays','videoViews|Video views','views2|2-second continuous video plays|2-second video views','views3|3-second video views|3-second video plays','thruplays|ThruPlays','delivered|Delivered impressions|Actual impressions'
].join(';'))
register('count','unique','reach|Reach|Estimated campaign reach|Unique users;uniqueClicks|Unique clicks|Unique clicks (all);uniqueLinkClicks;recall|Estimated ad recall lift (people);planned|Planned impressions;estimated|Estimated impressions')
register('currency','sum','spend|Spend|Cost|Spent|Amount spent|Total spent|Total cost|Cost in local currency;value|Conversion value|Conv. value|Total conv. value;allValue|All conversion value|All conv. value;purchaseValue|Purchases conversion value|Purchase conversion value;sales|Order-created sales|Order created sales;revenue;pipeline|Pipeline value;newCustomerValue;cogs|Cost of goods sold;profit|Gross profit')
register('currency','source','budget|Budget|Campaign budget|Daily budget|Ad set budget;bid|Bid amount|Bid;maxCpc|Maximum CPC|Max. CPC|Keyword max CPC;groupCpc|Ad group default max. CPC;audienceCpc|Audience segment max CPC;targetCpa|Target CPA;avgCost|Average cost|Avg cost;cpv|Average CPV|Avg CPV|Cost per video view;recallCost|Cost per estimated ad recall lift (people);messageCost|Cost per messaging conversation started|Cost per conversation started;sendCost|Cost per send;applicationCost|Cost per job application')
register('ratio','source','frequency;targetRoas|Target ROAS;qualityScore|Quality score|Quality score (hist.);websiteRoas|Website purchase ROAS;appRoas|App purchase ROAS;score|Optimization score;watchTime|Average video watch time|Video average play time')
register('percent','source','share|Impression share|Search Impr. share (Auction Insights)|Search impr. share|Search impression share;overlap|Overlap rate|Search overlap rate;above|Position above rate;top|Top of page rate|Impr. (Top) %|Top impression percentage;absoluteTop|Absolute top of page rate|Abs. top of page rate|Impr. (Abs. Top) %;outrank|Outranking share|Search outranking share;lostRank|Search lost IS (rank);lostBudget|Search lost IS (budget);exactShare|Search exact match IS;viewability|Viewability rate|Active View viewability;penetration|Audience penetration;adjustment|Bid adjustment|Audience segment bid adj.;recallRate|Estimated ad recall lift rate;completionRate|Video completion rate|Completion rate;viewRate|View rate|Video view rate')
for(const n of [25,50,75,95,100]){
  register('count','sum','video'+n+'|Video plays at '+n+'%|Video views at '+n+'%')
  register('percent','source','rate'+n+'|Video played to '+n+'%|Video '+n+'% completion rate')
}
export const ratios={}
function ratio(id,label,a,b,k=1,unit='currency'){
  register(unit,'ratio',id+'|'+label)
  ratios[id]=[a,b,k]
  fields[id].inputs=[a,b]
  fields[id].description=fields[a].label+' ÷ '+fields[b].label+(k!==1?' × '+k:'')+'. Calculated from totals, excluding undefined denominators.'
}
ratio('ctr','CTR|Click through rate','clicks','impressions',100,'percent')
ratio('cpc','CPC|Avg. CPC|Average CPC|Cost per click','spend','clicks')
ratio('cpm','CPM|Avg. CPM|Average CPM|Effective CPM|CPM (cost per 1,000 impressions)','spend','impressions',1000)
ratio('linkCpc','Link CPC|CPC (cost per link click)','spend','linkClicks')
ratio('linkCtr','Link CTR|CTR (link click-through rate)','linkClicks','impressions',100,'percent')
ratio('allCtr','CTR (all)','allClicks','impressions',100,'percent')
ratio('allCpc','CPC (all)','spend','allClicks')
ratio('cpa','CPA|Cost per conversion|Cost / conv.','spend','conversions')
ratio('allCpa','Cost per all conversions|Cost / all conv.','spend','allConversions')
ratio('cpl','Cost per lead|CPL','spend','leads')
ratio('roas','ROAS|Conversion value per cost|Conv. value / cost','value','spend',1,'ratio')
ratio('purchaseRoas','Purchase ROAS|Purchase ROAS (return on ad spend)','purchaseValue','spend',1,'ratio')
ratio('orderRoas','Order created ROAS','sales','spend',1,'ratio')
for(const [id,label,a,b] of [
  ['cvr','Conversion rate|Conv. rate','conversions','interactions'],['allCvr','All conversion rate|All conv. rate','allConversions','interactions'],
  ['interactionRate','Interaction rate','interactions','impressions'],['engagementRate','Engagement rate','engagements','impressions'],
  ['invalidRate','Invalid click rate','invalidClicks','clicks'],['openRate','Open rate','opens','sends'],
  ['formRate','Lead form completion rate','submissions','formOpens'],['delivery','Delivery rate','delivered','planned'],
  ['utilization','Budget utilization','spend','budget']
])ratio(id,label,a,b,100,'percent')
for(const [id,label,b] of [['cpr','Cost per result','results'],['cpp','Cost per purchase','purchases'],['costLpv','Cost per landing page view','lpv'],['cpe','Cost per engagement','engagements'],['costThru','Cost per ThruPlay','thruplays'],['costReach','Cost per 1,000 people reached','reach']])ratio(id,label,'spend',b,b==='reach'?1000:1)
ratio('aov','Average order value','revenue','orders')
export function identify(header,platform){
  const name=norm(header)
  if(platform==='meta' && name==='conversions') return 'conversions'
  if(platform==='x' && name==='promoted tweet id')return 'post'
  if(platform==='linkedin' && name==='company')return 'company'
  if(platform==='jiohotstar' && name==='platform')return 'publisher'
  if(platform==='google' && name==='views')return 'videoViews'
  return aliases.get(name)
}
export function field(id,platform,reportType){
  return {...(fields[id]||{id,label:id,aggregation:'none',description:'Unverified source field. No automatic totals.'}),platform,reportType}
}

const explain={
  impressions:'Times an ad appeared, including repeat exposure. Useful for measuring delivery.',
  reach:'People or accounts reached at least once. Only valid at the scope supplied by the network.',
  spend:'Reported advertising cost in the account currency. Excludes conversions and exchange assumptions.',
  clicks:'Count of recorded clicks. Network definitions differ. Link clicks are identified separately.',
  linkClicks:'Clicks on ad links. Compare with landing page views to investigate traffic loss.',
  leads:'Reported lead events. Check qualification and CRM records before estimating sales.',
  conversions:'Attributed conversion actions. Source definitions and attribution windows may differ.',
  cpm:'Spend per 1,000 impressions. Compare delivery costs for similar audiences.',
  ctr:'Clicks divided by impressions, multiplied by 100. Shows response to ad exposure.',
  cpc:'Spend divided by clicks. Lower traffic cost alone does not imply higher profit.',
  cpa:'Spend divided by recorded conversions. Undefined without positive conversions.',
  cpl:'Spend divided by attributed leads. Check lead quality before changing budgets.',
  roas:'Attributed conversion value divided by ad spend. Revenue return excludes business costs.',
  frequency:'Average impressions per reached person where matching reach is available.',
  share:'Share of eligible auctions in which ads appeared. Source bounds remain inequalities.',
  overlap:'How often a competitor also appeared when your ad appeared. Does not identify the winning bid.'
}
for(const [id,text] of Object.entries(explain))fields[id].description=text
