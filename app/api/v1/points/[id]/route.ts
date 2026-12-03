import { ApiError, withPartnerAuth } from '@/lib/partnerApi/withPartnerAuth';
import { getPoint } from '@/lib/partnerApi/content';

export const dynamic = 'force-dynamic';

export const GET = withPartnerAuth('/v1/points/:id', async ({ lang, params }) => {
  const point = await getPoint(params.id, lang);
  if (!point) throw new ApiError('not_found', `No point "${params.id}" in language "${lang}".`);
  return { lang, point };
});
