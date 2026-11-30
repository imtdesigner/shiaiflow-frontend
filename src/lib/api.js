// Thin data layer over Supabase. Pages call these instead of building queries.
import { supabase } from '../supabaseClient';
import { directKoQualifiers } from './tournament/draw.js';
import { getTemplate, thirdPlaceFight } from './tournament/ko.js';
import { courtPlan, drawCourts } from './tournament/courts.js';
import { GRADES } from './tournament/eligibility.js';

function unwrap({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// --- tournaments -------------------------------------------------------------

export async function listMyTournaments() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const rows = unwrap(await supabase
    .from('tournament_members')
    .select('role, tournaments(id, name, start_date, city, status)')
    .eq('user_id', user.id));
  return rows
    .filter((r) => r.tournaments)
    .map((r) => ({ ...r.tournaments, role: r.role }))
    .sort((a, b) => String(b.start_date ?? '').localeCompare(String(a.start_date ?? '')));
}

export async function updateTournament(id, fields) {
  return unwrap(await supabase.from('tournaments').update(fields).eq('id', id).select().single());
}

/** Link name check: 'free', 'yours' (your earlier tournament uses it) or 'taken'. */
export async function linkStatus(slug) {
  return unwrap(await supabase.rpc('link_status', { s: slug }));
}

/** Upload a tournament logo (owner / organizers); returns its public URL. */
export async function uploadLogo(tournamentId, file) {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase();
  const path = `${tournamentId}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('tournament-logos').upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  const url = supabase.storage.from('tournament-logos').getPublicUrl(path).data.publicUrl;
  await updateTournament(tournamentId, { logo_url: url });
  return url;
}

/**
 * Public page key → tournament id: an id, or a link name (the newest
 * published edition). Also the published editions sharing the link (newest first).
 */
export async function resolveTournament(key, isId) {
  if (isId) {
    const t = unwrap(await supabase.from('tournaments').select('id, slug').eq('id', key).maybeSingle());
    if (!t) return { id: key, editions: [] };
    return { id: key, slug: t.slug, editions: t.slug ? await listEditions(t.slug) : [] };
  }
  const editions = await listEditions(key.toLowerCase());
  return { id: editions[0]?.id ?? null, slug: key.toLowerCase(), editions };
}

async function listEditions(slug) {
  return unwrap(await supabase.from('tournaments').select('id, name, start_date')
    .eq('slug', slug).eq('is_public', true)
    .order('start_date', { ascending: false, nullsFirst: false }));
}

/**
 * Published tournaments. Active (default): signup open, signup closed or
 * ongoing — soonest first. Past: finished, or over by date — latest first.
 */
export async function listPublicTournaments({ past = false } = {}) {
  const rows = unwrap(await supabase.from('tournaments')
    .select('id, name, slug, logo_url, start_date, end_date, venue, city, country, status, tables_open_at, registration_open, registration_deadline, categories(name, kind, sort_order)')
    .eq('is_public', true)
    .order('start_date', { ascending: true, nullsFirst: false })
    .limit(200));
  const today = new Date().toISOString().slice(0, 10);
  const isPast = (t) => t.status === 'finished' || (t.status !== 'running' && t.end_date && t.end_date < today);
  for (const t of rows) t.categories?.sort((a, b) => a.sort_order - b.sort_order);
  const list = past ? rows.filter(isPast).reverse() : rows.filter((t) => !isPast(t));
  try {
    const orgs = await tournamentOrganizers(list.map((t) => t.id));
    for (const t of list) t.organizer = orgs[t.id] ?? null;
  } catch { /* organizer names are optional */ }
  return list;
}

/** Public registration (no account) — individual, or joining / naming a team. */
export async function publicRegister(categoryId, person) {
  return unwrap(await supabase.rpc('public_register', {
    c_id: categoryId,
    last_name: person.last_name,
    first_name: person.first_name ?? '',
    club: person.club || null,
    grade: person.grade || null,
    team_id: person.team_id || null,
    team_name: person.team_name || null,
    gender: person.gender || null,
    birth_year: person.birth_year ? Number(person.birth_year) : null,
    grade_rank: person.grade_rank === '' || person.grade_rank == null ? null : Number(person.grade_rank),
    email: person.email || null,
    birth_date: person.birth_date || null,
    dojo_email: person.dojo_email || null,
    consents: person.consents && Object.keys(person.consents).length ? person.consents : null,
    as_ronin: !!person.as_ronin,
    as_request: !!person.as_request,
    request_reason: person.request_reason || null,
    note: person.note?.trim() || null,
  }));
}

/** Public team registration when teams register first and pick members. */
export async function publicRegisterTeam(categoryId, team) {
  return unwrap(await supabase.rpc('public_register_team', {
    c_id: categoryId, team_name: team.name, club: team.club || null, member_ids: team.members,
  }));
}

/** Score events of several fights (live results). */
export async function listEventsFor(matchIds) {
  if (!matchIds.length) return [];
  return unwrap(await supabase.from('score_events').select('match_id, bout_id, side, type').in('match_id', matchIds).order('id'));
}

/** Position bouts of team matches, with the competitors' names (court display). */
export async function listBouts(matchIds) {
  if (!matchIds.length) return [];
  return unwrap(await supabase.from('bouts')
    .select('id, match_id, position, status, decision, fusen, is_encho, red_competitor_id, white_competitor_id, '
      + 'red:competitors!bouts_red_competitor_id_fkey(last_name, first_name, display_name), '
      + 'white:competitors!bouts_white_competitor_id_fkey(last_name, first_name, display_name)')
    .in('match_id', matchIds));
}

/** Teams of a tournament with members (public registration, team lists). */
export async function listTeams(tournamentId) {
  return unwrap(await supabase.from('teams')
    .select('id, name, club, team_members(competitor_id, sort_order, competitor:competitors(last_name, first_name))')
    .eq('tournament_id', tournamentId).order('name'));
}

export async function getTournament(id) {
  return unwrap(await supabase.from('tournaments').select('*').eq('id', id).single());
}

export async function createTournament(fields, categories = []) {
  const t = unwrap(await supabase.from('tournaments').insert(fields).select().single());
  if (categories.length) {
    unwrap(await supabase.from('categories').insert(
      categories.map((c, i) => ({ ...c, tournament_id: t.id, sort_order: i })),
      { defaultToNull: false }, // fields a category leaves out get the column default
    ));
  }
  return t;
}

// --- categories ----------------------------------------------------------------

/** Private contacts of a tournament's competitors (organizers only): Map(competitor id → row). */
export async function listContacts(competitorIds) {
  const rows = [];
  // in chunks: a whole tournament's ids would make the URL too long
  for (let i = 0; i < competitorIds.length; i += 100) {
    rows.push(...unwrap(await supabase.from('competitor_contacts')
      .select('competitor_id, email, dojo_email, birth_date, consents, note').in('competitor_id', competitorIds.slice(i, i + 100))));
  }
  return new Map(rows.map((r) => [r.competitor_id, r]));
}

/**
 * Tournaments whose categories can be copied: your own (any) and every
 * published one, with their categories. Newest first, own ones on top.
 */
export async function listCategorySources() {
  const { data: { user } } = await supabase.auth.getUser();
  const rows = unwrap(await supabase.from('tournaments')
    .select('id, name, start_date, city, owner_id, is_public, categories(*)')
    .order('start_date', { ascending: false, nullsFirst: false })
    .limit(300));
  const own = (t) => user && t.owner_id === user.id;
  for (const t of rows) {
    t.own = own(t);
    t.categories = (t.categories ?? []).filter((c) => c.status !== 'cancelled').sort((a, b) => a.sort_order - b.sort_order);
  }
  return rows.filter((t) => t.categories.length).sort((a, b) => (b.own - a.own));
}

export async function listCategories(tournamentId) {
  return unwrap(await supabase
    .from('categories')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('sort_order'));
}

/** Add a category to an existing tournament (Edit tournament → Categories), at the end. */
export async function addCategory(tournamentId, row, sortOrder) {
  return unwrap(await supabase.from('categories').insert({ ...row, tournament_id: tournamentId, sort_order: sortOrder }, { defaultToNull: false }).select().single());
}

/** Delete a category (only one without entries; the page checks). */
export async function deleteCategory(id) {
  unwrap(await supabase.from('categories').delete().eq('id', id));
}

export async function updateCategory(id, fields) {
  return unwrap(await supabase.from('categories').update(fields).eq('id', id).select().single());
}

/** Cancel a category that will not be held (e.g. 3 entries and no merge). */
export async function cancelCategory(id) {
  return updateCategory(id, { status: 'cancelled' });
}

/** Re-open a cancelled category for registration. */
export async function restoreCategory(id) {
  return updateCategory(id, { status: 'registration' });
}

/** Move every entry to another category and cancel the source; returns moved count. */
export async function moveCategoryEntries(sourceId, targetId) {
  return unwrap(await supabase.rpc('move_category_entries', { src: sourceId, dst: targetId }));
}

// --- competitors, teams, entries -------------------------------------------------

export async function listEntries(categoryId) {
  return unwrap(await supabase
    .from('entries')
    .select('id, checked_in, tier, competitor:competitors(id, last_name, first_name, display_name, club, grade, gender, birth_year, grade_rank), team:teams(id, name, club)')
    .eq('category_id', categoryId)
    .order('created_at'));
}

export async function listCompetitors(tournamentId) {
  return unwrap(await supabase
    .from('competitors')
    .select('*')
    .eq('tournament_id', tournamentId)
    .order('last_name'));
}

/** Add a person to a category, reusing an existing competitor with the same name and club. */
export async function addCompetitorEntry(tournamentId, categoryId, person) {
  const lastName = person.last_name.trim().toUpperCase();
  const firstName = (person.first_name ?? '').trim();
  const club = (person.club ?? '').trim() || null;
  let q = supabase.from('competitors').select('id')
    .eq('tournament_id', tournamentId).eq('last_name', lastName).eq('first_name', firstName);
  q = club ? q.eq('club', club) : q.is('club', null);
  const found = unwrap(await q.maybeSingle());
  const competitor = found ?? unwrap(await supabase.from('competitors').insert({
    tournament_id: tournamentId,
    last_name: lastName,
    first_name: firstName,
    club,
    grade: (person.grade ?? '').trim() || null,
    gender: person.gender || null,
    birth_year: person.birth_year ? Number(person.birth_year) : (person.birth_date ? Number(person.birth_date.slice(0, 4)) : null),
    grade_rank: person.grade_rank === '' || person.grade_rank == null ? null : Number(person.grade_rank),
  }).select('id').single());
  if (person.birth_date) {
    // the date of birth is private (organizers only)
    unwrap(await supabase.from('competitor_contacts')
      .upsert({ competitor_id: competitor.id, birth_date: person.birth_date }, { onConflict: 'competitor_id' }));
  }
  return unwrap(await supabase.from('entries')
    .insert({ category_id: categoryId, competitor_id: competitor.id, checked_in: !!person.checked_in })
    .select().single());
}

export async function addTeamEntry(tournamentId, categoryId, { name, club, members = [], checked_in = true }) {
  const team = unwrap(await supabase.from('teams')
    .insert({ tournament_id: tournamentId, name: name.trim().toUpperCase(), club: club?.trim() || null })
    .select('id').single());
  for (const [i, m] of members.entries()) {
    if (!m.last_name?.trim()) continue;
    const c = unwrap(await supabase.from('competitors').insert({
      tournament_id: tournamentId,
      last_name: m.last_name.trim().toUpperCase(),
      first_name: (m.first_name ?? '').trim(),
      club: club?.trim() || null,
    }).select('id').single());
    unwrap(await supabase.from('team_members').insert({ team_id: team.id, competitor_id: c.id, sort_order: i }));
  }
  return unwrap(await supabase.from('entries')
    .insert({ category_id: categoryId, team_id: team.id, checked_in: !!checked_in }).select().single());
}

export async function setCheckedIn(entryId, checkedIn) {
  return unwrap(await supabase.from('entries').update({ checked_in: checkedIn }).eq('id', entryId));
}

/** Entry ids marked paid (organizers only; a record, nothing depends on it). */
export async function listPaid(entryIds) {
  const rows = [];
  for (let i = 0; i < entryIds.length; i += 100) {
    rows.push(...unwrap(await supabase.from('entry_paid').select('entry_id').in('entry_id', entryIds.slice(i, i + 100))));
  }
  return new Set(rows.map((r) => r.entry_id));
}

export async function setPaid(entryId, paid) {
  if (paid) return unwrap(await supabase.from('entry_paid').upsert({ entry_id: entryId }, { onConflict: 'entry_id' }));
  return unwrap(await supabase.from('entry_paid').delete().eq('entry_id', entryId));
}

/** Set or clear (null) the strength tier (1–6) of an entry. */
export async function setTier(entryId, tier) {
  const { error } = await supabase.from('entries').update({ tier }).eq('id', entryId);
  if (error?.code === '23505') {
    throw new Error(tier === 1 ? 'This category already has a champion.' : 'This category already has a runner-up.');
  }
  if (error) throw new Error(error.message);
}

/** Put an already registered competitor into another category (organizer; rules only warn). */
export async function addExistingEntry(categoryId, competitorId, checkedIn = true) {
  return unwrap(await supabase.from('entries')
    .insert({ category_id: categoryId, competitor_id: competitorId, checked_in: checkedIn }).select().single());
}

/** Find or create a competitor by name + club (organizer). */
export async function findOrCreateCompetitor(tournamentId, person) {
  const lastName = person.last_name.trim().toUpperCase();
  const firstName = (person.first_name ?? '').trim();
  const club = (person.club ?? '').trim() || null;
  let q = supabase.from('competitors').select('id')
    .eq('tournament_id', tournamentId).eq('last_name', lastName).eq('first_name', firstName);
  q = club ? q.eq('club', club) : q.is('club', null);
  const found = unwrap(await q.maybeSingle());
  if (found) return found.id;
  return unwrap(await supabase.from('competitors')
    .insert({ tournament_id: tournamentId, last_name: lastName, first_name: firstName, club }).select('id').single()).id;
}

/** Correct a competitor's data (organizers): shows in every category and team of the tournament. */
export async function updateCompetitor(id, person) {
  const rank = person.grade_rank === '' || person.grade_rank == null ? null : Number(person.grade_rank);
  unwrap(await supabase.from('competitors').update({
    last_name: person.last_name.trim().toUpperCase(),
    first_name: (person.first_name ?? '').trim(),
    club: (person.club ?? '').trim() || null,
    gender: person.gender || null,
    birth_year: person.birth_date ? Number(person.birth_date.slice(0, 4)) : (person.birth_year ? Number(person.birth_year) : null),
    grade_rank: rank,
    grade: rank == null ? null : GRADES.find((g) => g.rank === rank)?.label ?? null,
    display_name: null, // a short scoreboard name would keep the old spelling
  }).eq('id', id));
  if (person.birth_date) {
    unwrap(await supabase.from('competitor_contacts')
      .upsert({ competitor_id: id, birth_date: person.birth_date }, { onConflict: 'competitor_id' }));
  }
}

/** Teams of a category with their members (team editor). */
export async function listCategoryTeams(categoryId) {
  return unwrap(await supabase.from('entries')
    .select('id, team:teams(id, name, club, team_members(competitor_id, sort_order, competitor:competitors(id, last_name, first_name, club, gender, birth_year, grade_rank)))')
    .eq('category_id', categoryId).not('team_id', 'is', null).order('created_at'));
}

/** Requests to enter a category the person does not fit (organizers only). */
export async function listRequests(categoryId) {
  return unwrap(await supabase.from('category_requests')
    .select('reason, rule, created_at, competitor:competitors(id, last_name, first_name, club, gender, birth_year, grade_rank)')
    .eq('category_id', categoryId).order('created_at')).filter((r) => r.competitor);
}

/** Accept: individual → entry, team category → ronin (to be placed in a team). */
export async function acceptRequest(category, competitorId) {
  if (category.kind === 'team') await addRonin(category.id, competitorId);
  else {
    const { error } = await supabase.from('entries').insert({ category_id: category.id, competitor_id: competitorId, checked_in: true });
    if (error && error.code !== '23505') throw new Error(error.message);
  }
  return declineRequest(category.id, competitorId);
}

export async function declineRequest(categoryId, competitorId) {
  return unwrap(await supabase.from('category_requests').delete().eq('category_id', categoryId).eq('competitor_id', competitorId));
}

/** Ronin of a category: signed up without a team. */
export async function listRonin(categoryId) {
  return unwrap(await supabase.from('ronin')
    .select('competitor:competitors(id, last_name, first_name, club, gender, birth_year, grade_rank)')
    .eq('category_id', categoryId).order('created_at')).map((r) => r.competitor);
}

export async function removeRonin(categoryId, competitorId) {
  return unwrap(await supabase.from('ronin').delete().eq('category_id', categoryId).eq('competitor_id', competitorId));
}

/** Organizer adds a person to a team category as a ronin (no team yet). */
export async function addRonin(categoryId, competitorId) {
  return unwrap(await supabase.from('ronin').upsert({ category_id: categoryId, competitor_id: competitorId }, { onConflict: 'category_id,competitor_id' }));
}

/** Add members (competitor ids) to a team; a ronin placed in it stops being a ronin (DB trigger). */
export async function addTeamMembers(teamId, competitorIds) {
  const existing = unwrap(await supabase.from('team_members').select('sort_order').eq('team_id', teamId));
  let next = existing.reduce((m, x) => Math.max(m, x.sort_order + 1), 0);
  for (const id of competitorIds) {
    unwrap(await supabase.from('team_members').insert({ team_id: teamId, competitor_id: id, sort_order: next }));
    next += 1;
  }
}

/** Take a member out of a team; optionally keep them as a ronin of the category. */
export async function removeTeamMember(teamId, competitorId, roninCategoryId = null) {
  unwrap(await supabase.from('team_members').delete().eq('team_id', teamId).eq('competitor_id', competitorId));
  if (roninCategoryId) await addRonin(roninCategoryId, competitorId);
}

export async function renameTeam(teamId, { name, club }) {
  const { error } = await supabase.from('teams')
    .update({ name: name.trim().toUpperCase(), club: club?.trim() || null }).eq('id', teamId);
  if (error?.code === '23505') throw new Error('A team with this name already exists in this tournament.');
  if (error) throw new Error(error.message);
}

/** New team in a category from competitor ids (organizer). */
export async function createTeam(tournamentId, categoryId, { name, club, memberIds = [], checked_in = true }) {
  const { data: team, error } = await supabase.from('teams')
    .insert({ tournament_id: tournamentId, name: name.trim().toUpperCase(), club: club?.trim() || null }).select('id').single();
  if (error?.code === '23505') throw new Error('A team with this name already exists in this tournament.');
  if (error) throw new Error(error.message);
  await addTeamMembers(team.id, memberIds);
  return unwrap(await supabase.from('entries')
    .insert({ category_id: categoryId, team_id: team.id, checked_in: !!checked_in }).select().single());
}

/** Team entries of a category that already fought or are fighting (members then locked). */
export async function startedEntries(categoryId) {
  const rows = unwrap(await supabase.from('matches').select('red_entry_id, white_entry_id')
    .eq('category_id', categoryId).neq('status', 'scheduled'));
  return new Set(rows.flatMap((m) => [m.red_entry_id, m.white_entry_id]).filter(Boolean));
}

export async function removeEntry(entryId) {
  return unwrap(await supabase.from('entries').delete().eq('id', entryId));
}

// --- draw ----------------------------------------------------------------------

/** Pools of several categories with their members (pool standings). */
export async function listPools(categoryIds) {
  if (!categoryIds.length) return [];
  return unwrap(await supabase.from('pools')
    .select('id, number, category_id, manual_order, manual_reason, pool_entries(entry_id, position, final_place)')
    .in('category_id', categoryIds)
    .order('number'));
}

export async function getSavedDraw(categoryId) {
  const pools = unwrap(await supabase
    .from('pools')
    .select('id, number, pool_entries(entry_id, position)')
    .eq('category_id', categoryId)
    .order('number'));
  const matches = unwrap(await supabase
    .from('matches')
    .select('id, phase, label, pool_id, ko_no, red_code, white_code, red_entry_id, white_entry_id, shiaijo, end_block, court_manual, queue_order, status')
    .eq('category_id', categoryId)
    .order('queue_order'));
  return { pools, matches };
}

/** Remove pools and matches; refused once any match has started. */
export async function clearDraw(categoryId) {
  const started = unwrap(await supabase.from('matches').select('id')
    .eq('category_id', categoryId).neq('status', 'scheduled').limit(1));
  if (started.length) throw new Error('Matches have already started — the draw can no longer be changed.');
  unwrap(await supabase.from('matches').delete().eq('category_id', categoryId));
  unwrap(await supabase.from('pools').delete().eq('category_id', categoryId));
}

/** The draw with the category's fight for 3rd place (null when shared or not possible). */
function withThird(category, draw) {
  return { ...draw, thirdPlace: category.third_place === 'fight' ? thirdPlaceFight(draw.koTemplate) : null };
}

/**
 * KO fight rows of a template, the fight for 3rd place (if any) right before
 * the final. Labels F-<no>: W05 / L05 refer to the number.
 */
function koRows(category, template, courts, direct, startQueue) {
  const bronze = category.third_place === 'fight' ? thirdPlaceFight(template) : null;
  const finalNo = template[template.length - 1].no;
  const list = bronze ? [...template.filter((k) => k.no !== finalNo), bronze, template[template.length - 1]] : template;
  return list.map((k, i) => ({
    category_id: category.id,
    phase: 'ko',
    label: `F-${k.no}`,
    ko_no: k.no,
    red_code: k.red,
    white_code: k.white,
    red_entry_id: direct[k.red] ?? null,
    white_entry_id: direct[k.white] ?? null,
    shiaijo: courts.ko.get(k.no),
    end_block: courts.end.has(k.no),
    queue_order: startQueue + i + 1,
  }));
}

/**
 * Save a draw from buildDraw(): pools, pool matches and KO matches.
 * KO matches keep their template codes; for a direct KO the first round is filled in.
 */
export async function saveDraw(category, draw, tournament) {
  await clearDraw(category.id);
  const courts = drawCourts(withThird(category, draw), courtPlan(category, tournament));

  const poolRows = unwrap(await supabase.from('pools')
    .insert(draw.pools.map((_, i) => ({ category_id: category.id, number: i + 1 })))
    .select('id, number'));
  const poolId = Object.fromEntries(poolRows.map((p) => [p.number, p.id]));

  unwrap(await supabase.from('pool_entries').insert(draw.pools.flatMap((members, i) => members.map((entryId, j) => ({
    pool_id: poolId[i + 1], entry_id: entryId, position: j + 1,
  })))));

  let queue = 0;
  const rows = draw.poolMatches.map((m) => ({
    category_id: category.id,
    phase: 'pool',
    label: m.label,
    pool_id: poolId[m.pool],
    red_entry_id: m.red,
    white_entry_id: m.white,
    shiaijo: courts.pool[m.pool - 1],
    end_block: false,
    queue_order: (queue += 1),
  }));

  if (draw.koTemplate) {
    const direct = draw.directKo ? directKoQualifiers(draw.pools) : {};
    for (const r of koRows(category, draw.koTemplate, courts, direct, queue)) rows.push(r);
  }
  // defaultToNull: false → a column a row leaves out gets its default, not null
  if (rows.length) unwrap(await supabase.from('matches').insert(rows, { defaultToNull: false }));

  return updateCategory(category.id, {
    draw_seed: draw.seed,
    ko_template_code: draw.koCode,
    ko_template: draw.koTemplate,
    status: 'drawn',
  });
}

// --- shiaijo plan -----------------------------------------------------------------

/** Registered entry count per category id (the draw and the time estimate use every entry). */
export async function checkedInCounts(categoryIds) {
  if (!categoryIds.length) return {};
  const rows = unwrap(await supabase.from('entries').select('category_id').in('category_id', categoryIds));
  return rows.reduce((acc, r) => ({ ...acc, [r.category_id]: (acc[r.category_id] ?? 0) + 1 }), {});
}

/** Saved fights of drawn categories: [{ category_id, phase, ko_no, shiaijo, status }]. */
export async function listFights(categoryIds) {
  if (!categoryIds.length) return [];
  return unwrap(await supabase.from('matches')
    .select('id, category_id, phase, ko_no, shiaijo, end_block, status')
    .in('category_id', categoryIds));
}

/**
 * Save a KO template edited in the bracket editor (null = back to the default).
 * Before the draw it is stored on the category and used by the draw; after
 * the draw the KO fights are rebuilt from it — refused once a KO fight started.
 */
export async function saveKoTemplate(category, code, template, tournament) {
  const edited = !!template;
  if (category.status === 'registration' || category.status === 'cancelled') {
    return updateCategory(category.id, {
      ko_template_code: edited ? code : null, ko_template: template, ko_template_edited: edited,
    });
  }
  const { pools, matches } = await getSavedDraw(category.id);
  const ko = matches.filter((m) => m.phase === 'ko');
  if (ko.some((m) => m.status !== 'scheduled')) throw new Error('KO fights have already started — the bracket can no longer be changed.');
  const finalTemplate = template ?? getTemplate(code);
  const draw = {
    directKo: category.pool_size === 1,
    pools: pools.map((p) => [...p.pool_entries].sort((a, b) => a.position - b.position).map((pe) => pe.entry_id)),
    koTemplate: finalTemplate,
  };
  const courts = drawCourts(withThird(category, draw), courtPlan(category, tournament));
  const direct = draw.directKo ? directKoQualifiers(draw.pools) : {};
  const start = Math.max(0, ...matches.filter((m) => m.phase !== 'ko').map((m) => m.queue_order ?? 0));
  if (ko.length) unwrap(await supabase.from('matches').delete().in('id', ko.map((m) => m.id)));
  unwrap(await supabase.from('matches').insert(koRows(category, finalTemplate, courts, direct, start), { defaultToNull: false }));
  return updateCategory(category.id, { ko_template_code: code, ko_template: finalTemplate, ko_template_edited: edited });
}

/** Change the court of one fight by hand (null = back to the plan). */
export async function setFightCourt(match, court, category, tournament) {
  if (court === null) {
    unwrap(await supabase.from('matches').update({ court_manual: false }).eq('id', match.id));
    return applyCourts(category, tournament);
  }
  unwrap(await supabase.from('matches').update({ shiaijo: court, court_manual: true }).eq('id', match.id));
}

/** Every fight of a tournament's categories, with entry names resolved by the page. */
export async function listTournamentFights(categoryIds) {
  if (!categoryIds.length) return [];
  return unwrap(await supabase.from('matches')
    .select('id, category_id, phase, label, pool_id, ko_no, red_code, white_code, red_entry_id, white_entry_id, shiaijo, end_block, court_manual, queue_order, court_seq, status, winner_entry_id, decision, fusen, is_encho, finished_at')
    .in('category_id', categoryIds)
    .order('queue_order'));
}

/** Entries of several categories at once (names for the fight plan). */
export async function listEntriesFor(categoryIds) {
  if (!categoryIds.length) return [];
  return unwrap(await supabase
    .from('entries')
    .select('id, category_id, checked_in, tier, competitor:competitors(id, last_name, first_name, display_name, club, grade, gender, birth_year, grade_rank), team:teams(id, name, club)')
    .in('category_id', categoryIds));
}

/**
 * Re-apply the court plan to a drawn category: fights that have not started
 * get their court and end-of-tournament flag from the current plan.
 */
export async function applyCourts(category, tournament) {
  if (category.status === 'registration' || category.status === 'cancelled') return;
  const { pools, matches } = await getSavedDraw(category.id);
  const draw = {
    directKo: category.pool_size === 1,
    pools: pools.map((p) => p.pool_entries),
    koTemplate: category.ko_template,
  };
  const courts = drawCourts(withThird(category, draw), courtPlan(category, tournament));
  const poolIndex = Object.fromEntries(pools.map((p, i) => [p.id, i]));
  const groups = new Map(); // "court|end" -> ids
  for (const m of matches.filter((x) => x.status === 'scheduled' && !x.court_manual)) {
    const ko = m.phase === 'ko';
    const court = ko ? courts.ko.get(m.ko_no) : courts.pool[poolIndex[m.pool_id]];
    const end = ko && courts.end.has(m.ko_no);
    if (!court || (court === m.shiaijo && end === m.end_block)) continue;
    const key = `${court}|${end}`;
    groups.set(key, [...(groups.get(key) ?? []), m.id]);
  }
  for (const [key, ids] of groups) {
    const [court, end] = key.split('|');
    unwrap(await supabase.from('matches').update({ shiaijo: Number(court), end_block: end === 'true' }).in('id', ids));
  }
}

/** Change a category's courts (shiaijos / ko_shiaijos) and move its fights. */
/** Change the number of shiaijos: courts above n drop out of every category and the central courts. */
export async function changeCourtCount(tournament, categories, n) {
  const central = tournament.central_shiaijos ?? [];
  const t = await setTournamentCourts(tournament, { shiaijo_count: n, central_shiaijos: central.filter((s) => s <= n) }, []);
  for (const c of categories.filter((x) => x.status !== 'cancelled')) {
    const keep = (list) => (list ? list.filter((s) => s <= n) : null);
    const shiaijos = keep(c.shiaijos) ?? [];
    const ko = keep(c.ko_shiaijos);
    await setCategoryCourts(c, { shiaijos: shiaijos.length ? shiaijos : [1], ko_shiaijos: ko && ko.length ? ko : null }, t);
  }
  return t;
}

/** Delete a tournament with everything in it (owner only, by RLS). */
export async function deleteTournament(tournamentId) {
  unwrap(await supabase.from('tournaments').delete().eq('id', tournamentId));
}

export async function setCategoryCourts(category, fields, tournament) {
  const updated = await updateCategory(category.id, fields);
  await applyCourts(updated, tournament);
  return updated;
}

/** Change tournament-wide court options and move fights of all drawn categories. */
export async function setTournamentCourts(tournament, fields, categories) {
  const updated = await updateTournament(tournament.id, fields);
  for (const c of categories) await applyCourts(c, updated);
  return updated;
}

// --- draw adjustments after the draw (as little change as possible) ------------------

async function poolWithFights(poolId) {
  const pool = unwrap(await supabase.from('pools').select('id, number, category_id, pool_entries(entry_id, position)').eq('id', poolId).single());
  const fights = unwrap(await supabase.from('matches').select('id, status, shiaijo, court_seq, queue_order, phase').eq('pool_id', poolId));
  return { pool, fights };
}

/** Rebuild the fights of one pool for its current members (only when none started). */
async function rebuildPoolFights(pool, fights, members) {
  const { poolMatches } = await import('./tournament/pools.js');
  if (fights.some((f) => f.status !== 'scheduled')) throw new Error('Fights of this pool already started.');
  const poolFights = fights.filter((f) => f.phase === 'pool');
  const shiaijo = poolFights[0]?.shiaijo ?? 1;
  const queue = Math.min(...poolFights.map((f) => f.queue_order ?? 0), Number.MAX_SAFE_INTEGER);
  const seq = poolFights.some((f) => f.court_seq != null) ? Math.min(...poolFights.map((f) => f.court_seq ?? 0)) : null;
  if (fights.length) unwrap(await supabase.from('matches').delete().in('id', fights.map((f) => f.id)));
  const rows = poolMatches(members, pool.number).map((m, i) => ({
    category_id: pool.category_id,
    phase: 'pool',
    label: m.label,
    pool_id: pool.id,
    red_entry_id: m.red,
    white_entry_id: m.white,
    shiaijo,
    end_block: false,
    queue_order: (queue === Number.MAX_SAFE_INTEGER ? 0 : queue) + i,
    court_seq: seq == null ? null : seq + i,
  }));
  if (rows.length) unwrap(await supabase.from('matches').insert(rows, { defaultToNull: false }));
}

/**
 * Someone did not come: a new entry takes the same place in the draw (same
 * pool position, same fights). Only for fights that have not started.
 */
export async function replaceInDraw(categoryId, oldEntryId, newEntryId) {
  const fights = unwrap(await supabase.from('matches').select('id, status, red_entry_id, white_entry_id')
    .eq('category_id', categoryId).or(`red_entry_id.eq.${oldEntryId},white_entry_id.eq.${oldEntryId}`));
  if (fights.some((f) => f.status !== 'scheduled')) throw new Error('This competitor has already fought — withdraw instead.');
  const pools = unwrap(await supabase.from('pools').select('id').eq('category_id', categoryId));
  unwrap(await supabase.from('pool_entries').update({ entry_id: newEntryId })
    .in('pool_id', pools.map((p) => p.id)).eq('entry_id', oldEntryId));
  for (const f of fights) {
    unwrap(await supabase.from('matches').update({
      red_entry_id: f.red_entry_id === oldEntryId ? newEntryId : f.red_entry_id,
      white_entry_id: f.white_entry_id === oldEntryId ? newEntryId : f.white_entry_id,
    }).eq('id', f.id));
  }
}

/** A late entry fills a pool that is short of a player; that pool's fights are rebuilt. */
export async function addToPool(poolId, entryId) {
  const { pool, fights } = await poolWithFights(poolId);
  const members = [...pool.pool_entries].sort((a, b) => a.position - b.position).map((pe) => pe.entry_id);
  if (fights.some((f) => f.status !== 'scheduled')) throw new Error('Fights of this pool already started.');
  unwrap(await supabase.from('pool_entries').insert({ pool_id: pool.id, entry_id: entryId, position: members.length + 1 }));
  await rebuildPoolFights(pool, fights, [...members, entryId]);
}

/**
 * Withdraw an entry from its pool. Before the pool started: out of the pool,
 * its fights are rebuilt. Once started: the remaining fights are won by the
 * opponents (fusen-gachi, OO).
 */
export async function withdrawFromPool(poolId, entryId) {
  const { pool, fights } = await poolWithFights(poolId);
  if (fights.every((f) => f.status === 'scheduled')) {
    const members = [...pool.pool_entries].sort((a, b) => a.position - b.position).map((pe) => pe.entry_id).filter((id) => id !== entryId);
    unwrap(await supabase.from('pool_entries').delete().eq('pool_id', pool.id).eq('entry_id', entryId));
    for (const [i, id] of members.entries()) {
      unwrap(await supabase.from('pool_entries').update({ position: 100 + i }).eq('pool_id', pool.id).eq('entry_id', id));
    }
    for (const [i, id] of members.entries()) {
      unwrap(await supabase.from('pool_entries').update({ position: i + 1 }).eq('pool_id', pool.id).eq('entry_id', id));
    }
    await rebuildPoolFights(pool, fights, members);
    return { fusen: 0 };
  }
  const open = unwrap(await supabase.from('matches').select('id, red_entry_id, white_entry_id')
    .eq('pool_id', pool.id).eq('status', 'scheduled').or(`red_entry_id.eq.${entryId},white_entry_id.eq.${entryId}`));
  for (const f of open) {
    const side = f.red_entry_id === entryId ? 'white' : 'red';
    unwrap(await supabase.from('matches').update({
      fusen: side, status: 'finished', winner_entry_id: side === 'red' ? f.red_entry_id : f.white_entry_id,
      finished_at: new Date().toISOString(),
    }).eq('id', f.id));
  }
  return { fusen: open.length };
}

/** Confirm (or reopen) the draws of the tournament. */
export async function setDrawsConfirmed(tournamentId, confirmed) {
  return updateTournament(tournamentId, { draws_confirmed: confirmed });
}

// --- accounts and verification ---------------------------------------------------

/** Is the signed-in user an app admin (verifies dojo / federation accounts)? */
export async function amIAdmin() {
  const { data, error } = await supabase.rpc('am_i_admin');
  return !error && !!data;
}

/** Dojo and federation accounts for the admins, unverified first. */
export async function listOrganizationAccounts() {
  const rows = unwrap(await supabase.from('users')
    .select('id, email, name, role, city, country, website, contact_name, contact_email, verified_at, needs_review, review_state, review_note, created_at')
    .or('role.in.(dojo,regional,continental),needs_review.eq.true')
    .order('created_at', { ascending: false }));
  const order = (a) => (a.verified_at ? 2 : a.review_state ? 1 : 0); // waiting, answered, verified
  return rows.sort((a, b) => order(a) - order(b));
}

/** Every account with an email (PIN table devices sign in anonymously and are left out) — admins only. */
export async function listAllAccounts() {
  return unwrap(await supabase.from('users')
    .select('id, email, name, role, city, country, website, dojo_name, contact_name, contact_email, verified_at, needs_review, review_state, review_note, created_at')
    .neq('email', '')
    .order('name'));
}

/** Waiting for the admins = not verified and not answered (more info / rejected). */
export const accountWaiting = (a) => !a.verified_at && !a.review_state;

/** Verify (or withdraw the verification of) an account — admins only. */
export async function setAccountVerified(userId, verified) {
  const { data: { user } } = await supabase.auth.getUser();
  return unwrap(await supabase.from('users')
    .update({
      verified_at: verified ? new Date().toISOString() : null, verified_by: verified ? user.id : null,
      ...(verified ? { review_state: null, review_note: null } : {}),
    })
    .eq('id', userId).select('id, verified_at').single());
}

/** Admins: ask for more information or reject, with a note the account sees (and gets by email). */
export async function setAccountReview(userId, state, note) {
  return unwrap(await supabase.from('users')
    .update({ review_state: state, review_note: note, verified_at: null, verified_by: null })
    .eq('id', userId).select('id, review_state').single());
}

/** The account corrected its data after "more information" / "rejected" and sends it again. */
export async function resubmitAccount() {
  return unwrap(await supabase.rpc('resubmit_account'));
}

/** Account of the signed-in user (kind, verification). */
export async function myAccount() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  return unwrap(await supabase.from('users').select('id, name, role, verified_at, needs_review, review_state, review_note').eq('id', user.id).maybeSingle());
}

/** Change the account kind (RPC): verification starts again; a former dojo / federation turned individual needs the admins' approval. */
export async function changeAccountKind({ role, name, website, contactName, contactEmail }) {
  return unwrap(await supabase.rpc('change_account_kind', {
    new_role: role, new_name: name, new_website: website || null,
    new_contact_name: contactName || null, new_contact_email: contactEmail || null,
  }));
}

/** Organizer (name, kind, verified) per tournament id. */
export async function tournamentOrganizers(ids) {
  if (!ids.length) return {};
  const rows = unwrap(await supabase.rpc('tournament_organizers', { ids }));
  return Object.fromEntries(rows.map((r) => [r.tournament_id, r]));
}
