import { parseCsvText, validateRequiredHeaders } from './pos-csv';

describe('POS CSV parsing', () => {
  it('parses quoted fields and normalizes headers', () => {
    const parsed = parseCsvText(
      '\uFEFFexternal_id,SKU,Name,Price,Description\nP-1,SKU-1,"Rice, Premium",125.50,"Good rice"\n',
    );

    expect(parsed.headers).toEqual(['external_id', 'sku', 'name', 'price', 'description']);
    expect(parsed.rows[0]?.values.name).toBe('Rice, Premium');
  });

  it('reports missing and duplicate headers', () => {
    const parsed = parseCsvText('sku,sku,quantity\nA,A,10\n');
    const errors = validateRequiredHeaders(parsed, ['sku', 'name']);

    expect(errors.some((error) => error.reason.includes('Duplicate CSV header'))).toBe(true);
    expect(errors.some((error) => error.reason.includes('Missing required CSV header'))).toBe(true);
  });

  it('rejects an unclosed quoted field', () => {
    const parsed = parseCsvText('sku,name\nA,"Unclosed');
    expect(parsed.headerErrors[0]?.reason).toContain('Unclosed');
  });
});
