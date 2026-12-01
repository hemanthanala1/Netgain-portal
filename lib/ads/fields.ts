/**
 * Netgain Ads — Field Definitions & Measures
 * Decoupled from parser & xlsx for safe client-side bundling.
 */

import type { MeasureKey } from './types'

export interface MetaFieldDef {
  k: string
  label: string
  g: string
  re: RegExp[]
  derived?: boolean
  text?: boolean
}

export const META_FIELDS: MetaFieldDef[] = [
  { k: 'date', label: 'Date (day or reporting starts)', g: 'Where and when', re: [/^(day|date|reporting starts?|start date|date start)$/] },
  { k: 'date_end', label: 'Reporting ends', g: 'Where and when', re: [/^(reporting ends?|end date|date stop)$/] },
  { k: 'campaign', label: 'Campaign name', g: 'Structure', re: [/^campaign( name)?$/] },
  { k: 'adset', label: 'Ad set name', g: 'Structure', re: [/^ad ?set( name)?$/] },
  { k: 'ad', label: 'Ad name', g: 'Structure', re: [/^ad( name)?$/] },
  { k: 'objective', label: 'Objective', g: 'Structure', re: [/^(campaign )?objective$/] },
  { k: 'age', label: 'Age', g: 'Audience', re: [/^age( range| group)?$/] },
  { k: 'gender', label: 'Gender', g: 'Audience', re: [/^gender$/] },
  { k: 'placement', label: 'Placement or platform', g: 'Audience', re: [/^(placement|platform|publisher platform|platform placement)$/] },
  { k: 'region', label: 'Region', g: 'Audience', re: [/^(region|state|city|country|dma region)$/] },
  { k: 'cplpv', label: 'Cost per landing page view', g: 'Results', derived: true, re: [/cost per (landing page view|lpv)/] },
  { k: 'cpl', label: 'Cost per lead', g: 'Results', derived: true, re: [/cost per (lead|website lead|on facebook lead)/, /^cpl( |$)/] },
  { k: 'cpr', label: 'Cost per result', g: 'Results', derived: true, re: [/cost per result/] },
  { k: 'cpp', label: 'Cost per purchase', g: 'Results', derived: true, re: [/cost per (purchase|website purchase)/] },
  { k: 'roas', label: 'ROAS', g: 'Results', derived: true, re: [/roas|return on ad spend/] },
  { k: 'revenue', label: 'Conversion value', g: 'Results', re: [/purchases? conversion value|purchase value|^revenue$/] },
  { k: 'spend', label: 'Amount spent', g: 'Delivery and cost', re: [/^(amount spent|spend)/, /^cost$/] },
  { k: 'impr', label: 'Impressions', g: 'Delivery and cost', re: [/^impressions?/] },
  { k: 'reach', label: 'Reach', g: 'Delivery and cost', re: [/^reach/] },
  { k: 'freq', label: 'Frequency', g: 'Delivery and cost', derived: true, re: [/^frequency/] },
  { k: 'clicksLink', label: 'Link clicks', g: 'Delivery and cost', re: [/^link clicks?$/] },
  { k: 'clicksOut', label: 'Outbound clicks', g: 'Delivery and cost', re: [/^outbound clicks?/] },
  { k: 'clicksAll', label: 'Clicks (all)', g: 'Delivery and cost', re: [/^clicks( all)?$/] },
  { k: 'ctrLink', label: 'CTR (link click-through rate)', g: 'Delivery and cost', derived: true, re: [/^ctr.*link|link click through rate/] },
  { k: 'ctrAll', label: 'CTR (all)', g: 'Delivery and cost', derived: true, re: [/^ctr/] },
  { k: 'cpcLink', label: 'CPC (cost per link click)', g: 'Delivery and cost', derived: true, re: [/^cpc.*link|cost per link click/] },
  { k: 'cpcAll', label: 'CPC (all)', g: 'Delivery and cost', derived: true, re: [/^cpc/, /^cost per click/] },
  { k: 'cpmCol', label: 'CPM (cost per 1,000 impressions)', g: 'Delivery and cost', derived: true, re: [/^cpm/, /cost per 1 ?000 impressions/] },
  { k: 'lpv', label: 'Landing page views', g: 'Results', re: [/^(website )?landing page views?$/] },
  { k: 'leads', label: 'Leads', g: 'Results', re: [/^(website |on facebook |meta )?leads?( (form|meta|all))?$/] },
  { k: 'results', label: 'Results', g: 'Results', re: [/^results$/] },
  { k: 'resultType', label: 'Result indicator', g: 'Results', text: true, re: [/^result (indicator|type)$/] },
  { k: 'purchases', label: 'Purchases', g: 'Results', re: [/^(website )?purchases?( all)?$/] },
  { k: 'engagements', label: 'Post or page engagements', g: 'Delivery and cost', re: [/^(post|page) engagements?$/] },
  { k: 'video', label: 'ThruPlays or video plays', g: 'Delivery and cost', re: [/^(thruplays?|video plays?)$/] },
  { k: 'messages', label: 'Messaging conversations started', g: 'Results', re: [/^messaging conversations started$/] }
]

export const MEASURES: MeasureKey[] = [
  'spend',
  'impr',
  'reach',
  'clicksLink',
  'clicksAll',
  'clicksOut',
  'lpv',
  'leads',
  'results',
  'purchases',
  'revenue',
  'engagements',
  'video',
  'messages'
]
