// Public linked ontology entities only. Never submit patient text to WDQS.
export async function fetchWikiLabels(getJson,ids){
 if(!Array.isArray(ids)||ids.length<1||ids.length>20||ids.some(id=>typeof id!=='string'||!/^Q[1-9]\d{0,14}$/.test(id)))throw Error('Invalid public Wikidata entity batch');
 const query=`PREFIX wd: <http://www.wikidata.org/entity/> PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#> PREFIX skos: <http://www.w3.org/2004/02/skos/core#> SELECT DISTINCT ?item ?term WHERE { VALUES ?item { ${ids.map(id=>'wd:'+id).join(' ')} } VALUES ?property { rdfs:label skos:altLabel } ?item ?property ?term . FILTER(LANG(?term) != "") } LIMIT 20001`;
 const data=await getJson('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(query),20_000_000);
 const rows=data?.results?.bindings;if(!Array.isArray(rows)||rows.length>20000)throw Error('Wikidata label result incomplete or over bound');
 const allowed=new Set(ids),result=new Map();for(const row of rows){const id=row?.item?.value?.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1],term=row?.term?.value,language=row?.term?.['xml:lang'];if(!id||!allowed.has(id)||typeof term!=='string'||!term.trim()||typeof language!=='string'||!language)continue;const terms=result.get(id)??new Set();terms.add(term);result.set(id,terms);}return result;
}
