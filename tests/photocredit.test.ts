import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { canonicalFileName, commonsFileName } from '../scripts/photoCredit.mts';

test('finds the file name in every shape of Commons URL', () => {
  assert.equal(
    commonsFileName('https://thumb.wikimedia.org/wikipedia/commons/thumb/1/13/Lamine_Yamal_France_v_Spain.jpg/250px-Lamine_Yamal_France_v_Spain.jpg'),
    'Lamine_Yamal_France_v_Spain.jpg',
  );
  assert.equal(
    commonsFileName('https://upload.wikimedia.org/wikipedia/commons/b/b4/Marc_Bartra_2013.jpg'),
    'Marc_Bartra_2013.jpg',
  );
  assert.equal(
    commonsFileName('https://commons.wikimedia.org/wiki/Special:FilePath/Isco%20Liver-RM.jpg?width=320'),
    'Isco Liver-RM.jpg',
  );
});

test('a photo from anywhere else needs no Commons credit', () => {
  assert.equal(commonsFileName('https://a.espncdn.com/i/headshots/mlb/players/full/33192.png'), null);
  assert.equal(commonsFileName('https://resources.premierleague.com/premierleague25/photos/players/110x140/118748.png'), null);
  assert.equal(commonsFileName('not a url'), null);
});

test('a lookalike hostname is not Wikimedia', () => {
  assert.equal(commonsFileName('https://wikimedia.org.evil.example/wikipedia/commons/a/ab/X.jpg'), null);
});

test('a file name means the same thing with spaces or underscores', () => {
  // MediaWiki answers with spaces where the URL had underscores. Treating those as two
  // different files threw away the credit for nearly every photograph in the app.
  assert.equal(canonicalFileName('Marc Bartra 2013.jpg'), 'Marc_Bartra_2013.jpg');
  assert.equal(canonicalFileName('Marc_Bartra_2013.jpg'), 'Marc_Bartra_2013.jpg');
  assert.equal(
    canonicalFileName(commonsFileName('https://commons.wikimedia.org/wiki/Special:FilePath/Isco%20Liver-RM.jpg?width=320')!),
    canonicalFileName(commonsFileName('https://upload.wikimedia.org/wikipedia/commons/a/ab/Isco_Liver-RM.jpg')!),
  );
});
