/* Tajweed colors legend (ألوان التجويد). Legend + rule metadata only:
 * we never recolor/rewrite Quranic text ourselves — coloring applies
 * only where the bundled text already carries tajweed markup. */
export const TAJWEED_RULES = [
    { id: 'qalqalah', label: 'القلقلة', color: '#2563eb', hint: 'قطب جد' },
    { id: 'madd', label: 'المد', color: '#dc2626', hint: 'إطالة حرف المد' },
    { id: 'ghunnah', label: 'الغنة', color: '#059669', hint: 'صوت من الخيشوم' },
    { id: 'ikhfa', label: 'الإخفاء', color: '#d97706', hint: 'إخفاء النون الساكنة والتنوين' },
    { id: 'idgham', label: 'الإدغام', color: '#7c3aed', hint: 'إدخال حرف في حرف' },
    { id: 'iqlab', label: 'الإقلاب', color: '#db2777', hint: 'قلب النون ميمًا عند الباء' },
    { id: 'silent', label: 'ما لا يُنطق', color: '#9ca3af', hint: 'حروف مكتوبة لا تُنطق' },
];
export const tajweedRule = (id) => TAJWEED_RULES.find((r) => r.id === id) || null;
