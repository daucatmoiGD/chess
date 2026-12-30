// Coach Mango's way of talking. It only rephrases facts found by the engine and the board code.
// Wording is picked from the move itself, so the same move always reads the same way.
const pick = (list, seed) => {
  let n = 7;
  for (const ch of seed) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return list[n % list.length];
};

export const FACES = { brilliant: '🤩', great: '😃', best: '😊', excellent: '🙂', good: '🙂', book: '🤓', inaccuracy: '🤔', mistake: '😬', blunder: '😱' };

const REACTIONS = {
  brilliant: ['WOW. Where did that come from?!', 'Oh, that is gorgeous!', 'Okay, now you are showing off!'],
  great: ['Yes!! You found it!', 'Ooh, sharp eyes!', 'That is exactly the one. Love it!'],
  best: ['Nice, that is just what I would play.', 'Spot on!', 'Yep, you nailed it.', 'Perfect, no notes.'],
  excellent: ['Very nice!', 'Lovely, I like that.', 'Good stuff!'],
  good: ['Sure, that works.', 'Alright, sensible enough.', 'Fair move!'],
  book: ['Ah, a classic opening move.', 'Right out of the opening books!', 'I know this one well.'],
  inaccuracy: ['Hmm… not quite.', 'Eh, I think you had something better.', 'It is playable, but I am a little unsure.'],
  mistake: ['Ooh, careful!', 'Uh-oh. That one hurts a bit.', 'Wait, wait… I do not love that.'],
  blunder: ['Oh no, no, no!', 'Yikes! That is a big one.', 'Oh dear… hold on a second.'],
};
export const reaction = (kind, seed) => pick(REACTIONS[kind], seed);

const CLAUSES = {
  'Castling secures the king and connects the rooks.': 'your king gets tucked away safely and your rooks can see each other',
  'It weakens the pawn cover around your king.': 'your king loses some of its pawn cover',
  'It develops a new piece.': 'you bring a new piece into the game',
  'It increases your control of the centre.': 'you grab more of the centre',
  'It gives up some control of the centre.': 'you let go of a bit of the centre',
  'It leaves you with doubled pawns.': 'you end up with doubled pawns',
  'It creates an isolated pawn.': 'one of your pawns is now all on its own',
  'It creates a passed pawn, a long-term asset.': 'you get a passed pawn, and that can be a real treasure later',
  'Bringing the queen out early lets the opponent gain time by attacking it.': 'your queen is out very early, so she is going to get chased around',
  'Moving the king gives up castling and leaves it exposed.': 'your king just gave up castling, and now it is out in the open',
  'A flank pawn move does not help development or the centre.': 'that edge pawn does not help your pieces or the centre',
  'Pushing pawns in front of an uncastled king creates weaknesses.': 'pushing those pawns before castling leaves holes near your king',
  'Moving the same piece again while others wait at home costs time.': 'that piece has moved already while its friends are still waiting at home',
};
const join = (parts) => (parts.length < 2 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);
const clauses = (facts) => facts.map((t) => CLAUSES[t]).filter(Boolean);
const cap = (t) => t[0].toUpperCase() + t.slice(1);

function feeling(win, mate, seed) {
  if (mate !== null) return mate ? 'And you have a forced mate. Go and find it!' : 'Honestly, I can see a forced mate against you now.';
  if (win >= 80) return pick(['You are winning this, keep your cool!', 'You are in great shape. Do not rush now.'], seed);
  if (win >= 62) return pick(['You are clearly on top here.', 'I have to admit, I like your side better.'], seed);
  if (win >= 44) return pick(['It is still anyone’s game.', 'We are pretty much even.'], seed);
  if (win >= 20) return pick(['I have the upper hand now, but you can fight back.', 'You are a bit behind, so stay alert.'], seed);
  return pick(['It looks rough, but do not give up. People slip all the time!', 'You are in trouble, but let us make me work for it.'], seed);
}

/**
 * f: facts {kind, seed, san, bestSan, playedIsBest, reply, replyMotifs, hung, losesMaterial,
 *    allowsMate, missedMate, bestIdea, bestWins, motifs, habits, positional, win, mate, advice}
 * Returns {short, full} — arrays of spoken paragraphs.
 */
export function talk(f) {
  const bad = ['inaccuracy', 'mistake', 'blunder'].includes(f.kind);
  const full = [], seed = f.seed;
  let problem = null, better = null;
  if (bad) {
    if (f.allowsMate) problem = `This lets me force checkmate${f.reply ? `, starting with ${f.reply}` : ''}!`;
    else if (f.hung) problem = `Your ${f.hung.name} on ${f.hung.square} does not have enough protection. I can just take it with ${f.reply}!`;
    else if (f.reply && f.replyMotifs.length) problem = `${pick(['Look what I can do now:', 'See the problem?'], seed)} ${f.reply}! ${f.replyMotifs.join(' ')}`;
    else if (f.reply) problem = `${pick(['My best answer is', 'What worries me for you is'], seed)} ${f.reply}${f.losesMaterial ? ', and you end up losing material' : ''}.`;
    if (f.missedMate) better = `And oh, you had a forced mate! It started with ${f.bestSan}.`;
    else if (f.bestSan && !f.playedIsBest) {
      better = f.bestIdea.length ? `You had ${f.bestSan} instead. ${f.bestIdea.join(' ')}`
        : f.bestWins ? `You had ${f.bestSan}, which wins material!`
          : `${pick(['I would have gone for', 'Much nicer would be', 'Next time, have a look at'], seed)} ${f.bestSan}.`;
    }
    if (problem) full.push(problem);
    if (better) full.push(better);
    const also = clauses([...f.habits, ...f.positional.filter((t) => !/^(It develops|It increases|It creates a passed|Castling)/.test(t))]);
    if (also.length) full.push(`Also, ${join(also)}.`);
  } else {
    if (f.motifs.length) full.push(f.motifs.join(' '));
    const all = [...f.positional, ...f.habits];
    const up = clauses(all.filter((t) => /^(It develops|It increases|It creates a passed|Castling)/.test(t)));
    const down = clauses(all.filter((t) => !/^(It develops|It increases|It creates a passed|Castling)/.test(t)));
    if (up.length) full.push(`${pick(['I like that', 'Good thinking:', 'Look,'], seed)} ${join(up)}.`);
    if (down.length) full.push(`${up.length ? 'Just keep in mind that' : 'One small thing:'} ${join(down)}.`);
    if (!f.playedIsBest && f.bestSan && f.kind !== 'book') full.push(`If I am being picky, ${f.bestSan} was a tiny bit stronger.`);
    if (!full.length) full.push(pick(['A calm, quiet move. Nothing falls apart, and sometimes that is exactly right.', 'Nice and steady. Your position stays in one piece.'], seed));
  }
  full.push(feeling(f.win, f.mate, seed));
  if (bad && f.advice) full.push(`${pick(['Little tip from me:', 'Here is a habit that really helps:'], seed)} ${cap(f.advice)}`);
  const short = bad ? [problem, better].filter(Boolean) : [full[0]];
  return { short: short.length ? short : [full[0]], full };
}
