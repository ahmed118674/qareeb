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

  // الاهتمامات — بيختار منها ٢ لـ ٤.
  // أول ٨ بيظهروا على طول، والباقي ورا "شوف أكتر" (شوف chips في app.js).
  // مهم: متغيرش نص اهتمام قديم — الناس اللي مختارينه هيفقدوا التوافق معاهم.
  interests: [
    'Flutter', 'Web', 'ذكاء اصطناعي', 'Data', 'UI/UX',
    'بايثون', 'جافاسكريبت', 'أمن سيبراني',
    'Machine Learning', 'شبكات', 'Cloud', 'DevOps',
    'Backend', 'Frontend', 'Databases', 'Testing', 'Algorithms',
    'Embedded', 'Game Dev', 'روبوتات', 'Product',
    'ستارت أب', 'فريلانس', 'مسابقات',
    'صناعة محتوى', 'مونتاج', 'تصوير', 'تصميم',
    'كتابة', 'قراءة', 'تسويق', 'لغات', 'رياضة', 'تطوع',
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
  supabase: {
    url: 'https://hmdplcyrzlsabqtlhwnz.supabase.co',
    anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhtZHBsY3lyemxzYWJxdGxod256Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1OTAwMjksImV4cCI6MjExMjE2NjAyOX0.VkJr_OHXG2mxmhQg_L226ajrzSwjHk0iwjxvY_vZ2wY',
  },

  // مفتاح الإشعارات العام (ده آمن إنه يبان — السري في سيرفر Vercel).
  vapidPublicKey: 'BGd7h7KZa1uagGn5gCGpHuEONO2GBxzCAMbyvC4uv2gOQ9dqTftEIhVcxgN4iZGuK95zHGfjEGX6U_d1f2xul8Q',
};
