# Writes data/openings-info.json (hand-written family guides).
import json, os
def g(level, description, ideas, plans, pros, cons, middlegame, traps=()):
    return dict(level=level, description=description, ideas=ideas, plans=plans, pros=pros, cons=cons, middlegame=middlegame,
                traps=[dict(name=n, moves=m, note=t) for n, m, t in traps])
G = {}
B, I, A = 'Beginner', 'Intermediate', 'Advanced'
G['Italian Game'] = g(B, "1.e4 e5 2.Nf3 Nc6 3.Bc4: the bishop eyes f7, Black's most sensitive square.",
 ["Develop quickly and aim at f7", "Build the centre with c3 and d4, or keep it closed with d3"], ["White: c3, d3, castle, then regroup the knight via d2-f1-g3", "Black: ...Bc5 or ...Nf6, ...d6, ...a6 and seek ...d5"],
 ["Natural, easy development", "Both sharp and quiet setups available"], ["Black equalises comfortably with accurate play"], ["Closed centre with slow manoeuvring on both wings after d3"],
 [("Blackburne Shilling Gambit", "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#", "4.Nxe5? is greedy; 4.Nxd4 or 4.c3 is safe.")])
G['Ruy Lopez'] = g(I, "3.Bb5 pressures the knight that defends e5. One of the deepest openings in chess.",
 ["Long-term pressure on e5", "Keep the tension and build a big centre"], ["White: O-O, Re1, c3, d4; knight to f1-g3", "Black: ...a6, ...b5, ...d6 and ...c5 queenside play"],
 ["Lasting, low-risk initiative"], ["Lots of theory", "Advantage often slow to convert"], ["Closed Spanish with a pawn duel around d4/e5"],
 [("Noah's Ark Trap", "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 d6 5. d4 b5 6. Bb3 Nxd4 7. Nxd4 exd4 8. Qxd4 c5 9. Qd5 Be6 10. Qc6+ Bd7 11. Qd5 c4", "8.Qxd4?? loses the b3 bishop to ...c5-c4.")])
G['Scotch Game'] = g(B, "3.d4 opens the centre at once.", ["Open lines early", "Use the space from the e4 pawn"], ["White: Nxd4, Nc3 or e5 ideas", "Black: pressure e4 with ...Nf6 and ...Re8, break with ...d5"],
 ["Clear plans, less theory than the Ruy Lopez"], ["Black gets free piece play"], ["Open centre, e4 against d6"])
G["King's Gambit"] = g(I, "2.f4 offers a pawn to deflect e5 and open the f-file.", ["Dominate the centre", "Attack f7 along the open file"], ["White: d4, Bc4, O-O, Bxf4", "Black: return the pawn at the right moment with ...d5"],
 ["Sharp attacking chances"], ["Weakens White's king", "Objectively risky"], ["Open f-file with kings under fire"])
G['Vienna Game'] = g(B, "2.Nc3 supports e4 and keeps f4 in reserve.", ["Flexible development", "Delayed King's Gambit ideas"], ["White: f4 or Bc4 with d3", "Black: ...Nf6 and ...d5"], ["Less common, easy to learn"], ["Less immediate pressure than 2.Nf3"], ["Semi-open f-file attacks"])
G["Petrov's Defense"] = g(I, "Black counter-attacks e4 with 2...Nf6.", ["Symmetry and solidity"], ["White: Nxe5 d6 Nf3, then d4 and Bd3", "Black: ...Nxe4 after ...d6, then ...d5 and active pieces"],
 ["Very solid"], ["Can be drawish", "Fewer winning chances"], ["Symmetrical pawns with an open e-file"],
 [("Copycat blunder", "1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nxe4 4. Qe2 Nf6 5. Nc6+", "3...Nxe4? is premature: play 3...d6 first.")])
G['Philidor Defense'] = g(B, "2...d6 defends e5 with a pawn.", ["Hold a compact centre"], ["White: d4, Nc3, Bc4", "Black: ...Nf6, ...Be7, ...c6"], ["Sturdy and simple"], ["Passive, less space"], ["White space edge against a compact Black position"],
 [("Legal's Mate", "1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5#", "Taking the queen allows mate; 5...dxe5 limits the damage.")])
G['Four Knights Game'] = g(B, "All four knights come out first.", ["Sound, symmetrical development"], ["White: Bb5 or d4", "Black: mirror sensibly, then break symmetry"], ["Teaches good development"], ["Quiet"], ["Symmetrical manoeuvring"])
G['Sicilian Defense'] = g(I, "1...c5 fights for d4 with a flank pawn and creates an unbalanced game.", ["Trade the c-pawn for White's d-pawn", "Play on the half-open c-file"], ["White: develop fast, often castle long and attack the king", "Black: ...a6, ...b5, pressure on c-file; sacrifice on c3 ideas"],
 ["Winning chances for Black"], ["Much theory", "Black's king can come under heavy attack"], ["Opposite-side castling with pawn storms"],
 [("Magnus Smith Trap", "1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 d6 6. Bc4 g6 7. Nxc6 bxc6 8. e5 dxe5 9. Bxf7+ Kxf7 10. Qxd8", "8...dxe5?? drops the queen.")])
G['French Defense'] = g(I, "1...e6 prepares ...d5 and builds a resilient pawn chain.", ["Attack White's centre with ...c5 and ...f6"], ["White: space on the kingside", "Black: queenside play and pressure on d4"], ["Solid with clear counterplay"], ["The c8 bishop is often passive"], ["Locked d4-e5 against d5-e6 chain"],
 [("Advance queen win", "1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6 6. Bd3 cxd4 7. cxd4 Nxd4 8. Nxd4 Qxd4 9. Bb5+", "7...Nxd4?? loses the queen to Bb5+; 7...Bd7 first.")])
G['Caro-Kann Defense'] = g(B, "1...c6 supports ...d5 without shutting in the c8 bishop.", ["Solid centre, healthy structure"], ["White: space with e5 or open play after Nc3", "Black: ...Bf5, ...e6, ...c5"], ["Very reliable"], ["Less dynamic"], ["Carlsbad-like or Advance chain positions"],
 [("Smothered e6 mate", "1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Qe2 Ngf6 6. Nd6#", "5...Ngf6?? allows mate because the e7 pawn is pinned.")])
G['Scandinavian Defense'] = g(B, "1...d5 challenges e4 immediately.", ["Remove White's e-pawn early"], ["White: gain time against the queen", "Black: ...c6, ...Bf5, ...e6"], ["Easy to learn"], ["The queen can lose tempi"], ["Caro-Kann style structure"])
G['Pirc Defense'] = g(I, "Black lets White build a centre, then strikes it.", ["Fianchetto and counter with ...e5 or ...c5"], ["White: f4 or Be3/Qd2 attack", "Black: ...e5/...c5, queenside play"], ["Flexible and fighting"], ["Gives White space"], ["Big White centre under pressure"])
G['Modern Defense'] = g(I, "1...g6 delays committing the knight.", ["Hypermodern pressure on d4"], ["White: occupy the centre", "Black: ...d6, ...a6, ...c5 or ...e5"], ["Very flexible"], ["Can become cramped"], ["Long diagonal battle"])
G["Alekhine Defense"] = g(A, "1...Nf6 invites White's pawns forward to target them.", ["Provoke overextension"], ["White: e5, d4, c4 space", "Black: ...d6, hit the centre"], ["Unbalancing"], ["Risky if the centre holds"], ["Far-advanced White pawns"])
G["Queen's Gambit Declined"] = g(B, "Black holds d5 with ...e6.", ["Classical centre control"], ["White: minority attack or e4 break", "Black: ...c5 or ...e5 freeing breaks"], ["Rock solid"], ["The c8 bishop needs a plan"], ["Carlsbad structure after cxd5 exd5"],
 [("Elephant Trap", "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. cxd5 exd5 6. Nxd5 Nxd5 7. Bxd8 Bb4+ 8. Qd2 Bxd2+ 9. Kxd2 Kxd8", "6.Nxd5?? loses a piece despite winning the queen for a moment.")])
G["Queen's Gambit Accepted"] = g(I, "Black takes on c4 and frees the pieces.", ["Give up the centre briefly, then hit back with ...c5"], ["White: e4 or e3 and Bxc4", "Black: ...a6, ...c5"], ["Free development"], ["White gets central space"], ["Isolated d-pawn positions"],
 [("Holding the pawn", "1. d4 d5 2. c4 dxc4 3. e3 b5 4. a4 c6 5. axb5 cxb5 6. Qf3", "Trying to keep c4 loses material on the long diagonal.")])
G['Slav Defense'] = g(I, "2...c6 supports d5 and keeps the c8 bishop free.", ["Solid structure with active bishop"], ["White: e3 and pressure", "Black: ...Bf5, ...dxc4 and ...b5 ideas"], ["Very reliable"], ["Symmetry can limit counterplay"], ["Semi-open c- and d-files"])
G["London System"] = g(B, "d4, Nf3 and Bf4: a setup playable against most Black replies.", ["Reliable triangle c3-d4-e3"], ["White: Bd3, Nbd2, Ne5 and kingside play", "Black: ...c5, ...Qb6, challenge the bishop"], ["Little theory"], ["Modest pressure"], ["e5 outpost with a kingside attack"])
G["King's Indian Defense"] = g(A, "Black allows a big centre, then attacks it with ...e5 or ...c5.", ["Dark-square counterplay"], ["White: queenside expansion with c5", "Black: ...f5 and a kingside attack"], ["Rich winning chances"], ["Black is cramped; errors are costly"], ["Closed centre with attacks on opposite wings"])
G["Nimzo-Indian Defense"] = g(I, "3...Bb4 pins the c3 knight and fights for e4.", ["Control e4", "Double White's c-pawns"], ["White: use the bishop pair", "Black: ...c5/...d5, blockade weak pawns"], ["Highly respected"], ["Gives up the bishop pair"], ["Doubled c-pawns against a blockade"])
G["Queen's Indian Defense"] = g(I, "...b6 and ...Bb7 control e4 from afar.", ["Light-square control"], ["White: g3 or a3", "Black: ...Be7, ...d5 or ...c5"], ["Solid"], ["Slow"], ["Hanging pawns or symmetrical fianchettos"])
G["Grünfeld Defense"] = g(A, "Black concedes the centre and pounds it with ...c5 and the g7 bishop.", ["Dynamic pressure on d4"], ["White: keep the big centre", "Black: ...c5, ...Nc6, ...Bg4"], ["Very active"], ["Theory heavy"], ["Pawn centre against long-diagonal pressure"])
G["Benoni Defense"] = g(A, "...c5 against d4 creates an asymmetrical structure.", ["Queenside majority against central majority"], ["White: e4-e5", "Black: ...b5, ...Re8"], ["Fighting play"], ["Weak d6"], ["White central majority"])
G['Dutch Defense'] = g(I, "1...f5 grabs e4 control.", ["Kingside space"], ["White: g3, pressure e6/e5", "Black: Stonewall or ...e5 in the Leningrad"], ["Unbalanced"], ["Weakens the king"], ["Stonewall with an e4 outpost"])
G['English Opening'] = g(I, "1.c4 controls d5 from the flank.", ["Flexible, often transposes"], ["White: g3, Bg2, queenside expansion", "Black: ...e5 reversed Sicilian or ...c5 symmetry"], ["Strategic, avoids sharp 1.e4 theory"], ["Slower initiative"], ["Fianchetto positions with queenside play"])
G['Réti Opening'] = g(I, "1.Nf3 d5 2.c4: pressure the centre from the sides.", ["Hypermodern control"], ["White: g3, b3, double fianchetto", "Black: hold d5 or advance ...d4"], ["Flexible"], ["Black can set up comfortably"], ["Long diagonals against a pawn centre"])
G['Bird Opening'] = g(I, "1.f4 controls e5.", ["Reversed Dutch"], ["White: Nf3, e3, b3", "Black: ...d5, ...g6 or From's Gambit 1...e5"], ["Surprise value"], ["Weakens e1-h4"], ["e5 control battle"])
G['Indian Defense: Budapest Gambit'] = g(I, "1.d4 Nf6 2.c4 e5: a gambit for quick piece play.", ["Regain e5 with active pieces"], ["White: Bf4, Nf3, a3", "Black: ...Ng4, ...Nc6, ...Qe7"], ["Surprise weapon"], ["White can keep a small edge"], ["Open e-file play"],
 [("Kieninger Trap", "1. d4 Nf6 2. c4 e5 3. dxe5 Ng4 4. Bf4 Nc6 5. Nf3 Bb4+ 6. Nbd2 Qe7 7. a3 Ngxe5 8. axb4 Nd3#", "8.axb4?? allows smothered mate.")])
G['Catalan Opening'] = g(A, "d4, c4 and g3: Queen's Gambit with a fianchetto.", ["Long-diagonal pressure"], ["White: regain c4, pressure b7/d5", "Black: ...dxc4 with ...a6-b5, or ...c6"], ["Lasting pressure"], ["Subtle play required"], ["Open c-file and long diagonal"])
os.chdir(os.path.dirname(os.path.abspath(__file__)) + '/..')
json.dump(G, open('data/openings-info.json', 'w'), ensure_ascii=False)
print(len(G), 'guides')
