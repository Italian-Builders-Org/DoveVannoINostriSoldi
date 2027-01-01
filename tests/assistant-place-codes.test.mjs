import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/register-ts-alias.mjs';
const { withPlaceCodes } = await import('../src/lib/assistant/place-codes.ts');

test('place names become the ISTAT codes the source requires', async () => {
  const codes = async (query) => { const result = await withPlaceCodes({ dataset: 'pnrr_progetti', ...query }); delete result.dataset; return result; };
  assert.deepEqual(await codes({ territory: 'Napoli' }), { territory: '063049' });
  assert.deepEqual(await codes({ territory: 'comune di Roma' }), { territory: '058091' });
  assert.deepEqual(await codes({ province: 'Napoli', region: 'Campania' }), { province: '063', region: '015' });
  assert.deepEqual(await codes({ region: 'Emilia Romagna' }), { region: '008' });
  assert.deepEqual(await codes({ region: 'Trentino-Alto Adige' }), { region: '004' });
  assert.deepEqual(await codes({ territory: '063049', region: '015' }), { territory: '063049', region: '015' });
});

test('AIFA has its own region codes: the converted query reads the region asked', async () => {
  const { queryPublicDataset } = await import('../src/lib/mcp/datasets.ts');
  for (const region of ['Puglia', 'Lombardia', 'Emilia-Romagna']) {
    const query = await withPlaceCodes({ dataset: 'aifa_farmaci_spesa', year: 2025, code: 'C09', region });
    const { regions } = await queryPublicDataset(query);
    assert.equal(regions.length, 1);
    assert.equal(regions[0].label.toLowerCase().replace(/\W/g, ''), region.toLowerCase().replace(/\W/g, ''));
  }
  await assert.rejects(withPlaceCodes({ dataset: 'aifa_farmaci_spesa', region: 'Trentino-Alto Adige' }), /041/);
});

test('an unknown or ambiguous place is refused, never guessed', async () => {
  await assert.rejects(withPlaceCodes({ dataset: 'pnrr_progetti', territory: 'Atlantide' }), /non trovata: Atlantide/);
  await assert.rejects(withPlaceCodes({ dataset: 'pnrr_progetti', territory: 'Samone' }), /omonimi/);
  await assert.rejects(withPlaceCodes({ dataset: 'pnrr_progetti', region: 'Padania' }), /Regione non trovata/);
  const other = { dataset: 'siope_comuni', region: 'Lombardia' };
  assert.equal(await withPlaceCodes(other), other);
});
