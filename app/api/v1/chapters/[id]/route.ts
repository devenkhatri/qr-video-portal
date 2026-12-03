import { ApiError, withPartnerAuth } from '@/lib/partnerApi/withPartnerAuth';
import { getChapter } from '@/lib/partnerApi/content';

export const dynamic = 'force-dynamic';

export const GET = withPartnerAuth('/v1/chapters/:id', async ({ lang, params }) => {
  const data = await getChapter(params.id, lang);
  if (!data) throw new ApiError('not_found', `No chapter "${params.id}" in language "${lang}".`);
  return { lang, ...data };
});
