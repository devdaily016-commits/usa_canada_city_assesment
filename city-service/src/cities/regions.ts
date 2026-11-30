export const COUNTRIES = ['CA', 'US'] as const;

export type Country = (typeof COUNTRIES)[number];

/** Postal codes of the provinces, territories and states of each country. */
export const REGIONS: Readonly<Record<Country, ReadonlySet<string>>> = {
  CA: new Set('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' ')),
  US: new Set(
    (
      'AK AL AR AZ CA CO CT DC DE FL GA HI IA ID IL IN KS KY LA MA MD ME MI ' +
      'MN MO MS MT NC ND NE NH NJ NM NV NY OH OK OR PA RI SC SD TN TX UT VA ' +
      'VT WA WI WV WY'
    ).split(' '),
  ),
};
