import { everyone, type Audience } from '@/lib/whatsapp/audience-rules';

/** Ready-made campaigns: who, why, and a text the owner can change. Only things the shop can stand behind are said. */
export type Starter = { key: string; ar: string; en: string; whyAr: string; whyEn: string; audience: Audience; body: string; buttonText: string; target: string; coupon: boolean };
const has = (categories: string[], id: string) => categories.includes(id);
export function starters(categories: string[]): Starter[] {
  const bag = ['handbag', 'bags'].find(c => has(categories, c)) ?? 'handbag';
  const list: Starter[] = [
    { key: 'pair', ar: 'قطعة تكمّل حقيبتك', en: 'Goes with their bag', whyAr: 'اشتروا حقيبة وما عندهم محفظة من أور.', whyEn: 'Bought a bag, have no UR wallet.', audience: { ...everyone, bought: [bag], notBought: ['wallets'] }, body: 'مرحباً {الاسم}،\nنتمنى حقيبتك من أور عاجبتك. جمعنا بصفحة وحدة محافظ الجلد الطبيعي اللي تكمّلها، بالألوان الموجودة هسه.', buttonText: 'المحافظ الموجودة', target: '/products/category/wallets', coupon: false },
    { key: 'back', ar: 'زباين طوّلوا', en: 'Win back', whyAr: 'آخر طلب إلهم مر عليه 45 يوم أو أكثر.', whyEn: 'Last order 45 days ago or more.', audience: { ...everyone, olderThan: 45 }, body: 'مرحباً {الاسم}،\nمر وقت على آخر طلب إلك من أور. حضرنا إلك كود خصم {الكود} على الطلب الجاي، ينكتب بصفحة إكمال الطلب.', buttonText: 'قطع أور', target: '/products/category/all', coupon: true },
    { key: 'new', ar: 'قطعة جديدة', en: 'New piece', whyAr: 'كل من وافق على العروض.', whyEn: 'Everyone who agreed to offers.', audience: { ...everyone }, body: 'مرحباً {الاسم}،\nنزلت بأور قطعة جديدة من الجلد الطبيعي. الصور والسعر والألوان كلها بالصفحة.', buttonText: 'صور وسعر القطعة', target: '/products/category/all', coupon: false },
    { key: 'thanks', ar: 'شكر لأكثر الزباين شراءً', en: 'Thank top buyers', whyAr: 'مشترياتهم 69,000 د.ع أو أكثر.', whyEn: 'Spent 69,000 IQD or more.', audience: { ...everyone, minSpent: 69000 }, body: 'مرحباً {الاسم}،\nأنت من أكثر الناس اللي اختاروا أور، وهذا كود خصم {الكود} شكراً منا. ينكتب بصفحة إكمال الطلب على أي قطعة تعجبك.', buttonText: 'قطع أور', target: '/products/category/all', coupon: true },
    { key: 'offer', ar: 'عرض لفترة محددة', en: 'Limited offer', whyAr: 'كل من وافق على العروض. اكتب تاريخ انتهاء العرض بالنص.', whyEn: 'Everyone who agreed. Write the end date in the text.', audience: { ...everyone }, body: 'مرحباً {الاسم}،\nعرض أور: كود خصم {الكود} لحد [اكتب آخر يوم]. ينكتب بصفحة إكمال الطلب.', buttonText: 'تفاصيل العرض', target: '/products/category/all', coupon: true },
  ];
  return list.filter(s => [...s.audience.bought, ...s.audience.notBought].every(c => has(categories, c)));
}
