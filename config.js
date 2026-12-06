// إعدادات التطبيق — أي حاجة عايز تغيرها في المشروع هتلاقيها هنا

export const CONFIG = {
  appName: 'قريب',
  tagline: 'اعرف مين حواليك في كليتك، بنفس سببك.',

  // نطاق الإطلاق: الكلية بس دلوقتي.
  // لما تحب تفتحها لكل الجامعة، غير facultyScope لـ 'menoufia' وبس.
  faculty: 'كلية الحاسبات والذكاء الاصطناعي — جامعة المنوفية',
  facultyScope: 'cai-menoufia',

  years: ['الفرقة الأولى', 'الفرقة التانية', 'الفرقة التالتة', 'الفرقة الرابعة'],

  // "انت هنا ليه؟" — الأربع اختيارات الأساسية
  reasons: [
    { id: 'study', label: 'أذاكر', icon: 'book' },
    { id: 'meet', label: 'أتعرف على ناس', icon: 'people' },
    { id: 'project', label: 'أعمل مشروع', icon: 'code' },
    { id: 'partner', label: 'ألاقي حد أشتغل معاه', icon: 'link' },
  ],

  // الاهتمامات — بيختار منها ٢ لـ ٤
  interests: [
    'Flutter', 'Web', 'ذكاء اصطناعي', 'Data', 'UI/UX',
    'بايثون', 'جافاسكريبت', 'أمن سيبراني', 'روبوتات', 'ستارت أب',
    'مسابقات', 'تصميم', 'كتابة', 'قراءة',
  ],

  // أسماء التابات الأربعة
  tabs: [
    { id: 'discover', label: 'اكتشف', href: '#/discover', icon: 'compass' },
    { id: 'connections', label: 'اتصالات', href: '#/connections', icon: 'users' },
    { id: 'messages', label: 'رسايل', href: '#/messages', icon: 'chat' },
    { id: 'profile', label: 'حسابي', href: '#/profile', icon: 'user' },
  ],

  // قاعدة البيانات (Supabase).
  // سيبها فاضية = التطبيق يشتغل تجريبي على المتصفح بس.
  supabase: { url: '', anonKey: '' },
};
