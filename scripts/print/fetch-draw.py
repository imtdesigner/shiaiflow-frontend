import json, urllib.request, sys
env = dict(l.strip().split('=',1) for l in open(sys.argv[1]) if '=' in l and not l.startswith('#'))
url = env['REACT_APP_SUPABASE_URL']; key = env['REACT_APP_SUPABASE_PUBLISHABLE_KEY']
T='9a40f29e-f784-40f5-930a-b294838f779e'
def get(path):
    r = urllib.request.Request(f"{url}/rest/v1/{path}", headers={'apikey':key,'Authorization':f'Bearer {key}'})
    return json.load(urllib.request.urlopen(r))
out = {
 't': get(f"tournaments?select=name,start_date,venue,slug&id=eq.{T}"),
 'cats': get(f"categories?select=id,name,kind,pool_size,advancing,third_place,sort_order,status&tournament_id=eq.{T}&order=sort_order"),
}
ids = ','.join(c['id'] for c in out['cats'])
out['pools'] = get(f"pools?select=id,category_id,number,pool_entries(position,entry:entries(competitor:competitors(first_name,last_name,club),team:teams(name,club)))&category_id=in.({ids})")
out['matches'] = get(f"matches?select=id,category_id,phase,label,pool_id,ko_no,red_code,white_code,shiaijo,red:entries!matches_red_entry_id_fkey(competitor:competitors(first_name,last_name,club),team:teams(name,club)),white:entries!matches_white_entry_id_fkey(competitor:competitors(first_name,last_name,club),team:teams(name,club))&category_id=in.({ids})")
json.dump(out, open(sys.argv[2],'w'), ensure_ascii=False)
print(len(out['cats']), len(out['pools']), len(out['matches']))
