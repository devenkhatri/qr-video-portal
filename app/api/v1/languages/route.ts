import { withPartnerAuth } from '@/lib/partnerApi/withPartnerAuth';
import { contentLanguages } from '@/lib/partnerApi/content';
import { LANGUAGES } from '@/lib/languages';

export const dynamic = 'force-dynamic';

/** Languages this partner may request that also have content. Needs no `lang` parameter. */
export const GET = withPartnerAuth(
  '/v1/languages',
  async ({ partner }) => {
    const available = new Set(await contentLanguages());
    return {
      languages: LANGUAGES.filter(l => partner.allowedLangs.includes(l.code) && available.has(l.code)).map(l => ({
        code: l.code,
        name: l.english,
      })),
    };
  },
  { requireLang: false }
);
