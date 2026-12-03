import { withPartnerAuth } from '@/lib/partnerApi/withPartnerAuth';
import { listChapters } from '@/lib/partnerApi/content';

export const dynamic = 'force-dynamic';

export const GET = withPartnerAuth('/v1/chapters', async ({ lang }) => ({
  lang,
  chapters: await listChapters(lang),
}));
