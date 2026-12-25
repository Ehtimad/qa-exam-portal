import {
  canManageUsers, canViewStudents, canApproveStudents, canViewResults, canExportResults,
  canManageQuestions, canUploadQuestions, canManageExams, canViewAnalytics, canManageGroups,
  canManageMaterials, canSendNotifications, canManageAds, canGiveFeedback, canManageForms, isStaff, canAssignRoles,
} from "./rbac";

export interface GuideSection {
  id: string;
  title: string;
  /** where it is in the menu */
  where?: string;
  steps: string[];
  /** short warnings or tips */
  notes?: string[];
}

type Rule = { show: (role: string) => boolean; section: GuideSection };

const student = (r: string) => r === "student";

// Each section appears only for the roles that can really do it (same checks as the app).
const RULES: Rule[] = [
  // ── student ─────────────────────────────────────────────────
  { show: student, section: {
    id: "start", title: "Qeydiyyat və giriş", where: "Ana səhifə → Qeydiyyat / Daxil ol",
    steps: [
      "«Qeydiyyat» səhifəsində ad soyad, e-poçt, şifrə yazın, qrupunuzu və müəlliminizi seçin.",
      "Qeydiyyat və girişdə «robot deyiləm» yoxlaması var: çox vaxt özü keçir, bəzən bir klik istəyir.",
      "Poçtunuza təsdiq linki gəlir: əvvəlcə ona keçin (gəlməyibsə «Spam» qovluğuna baxın və ya girişdə «Təsdiq linkini yenidən göndər»).",
      "Hesabınızı müəllim və ya admin təsdiqləyəndən sonra daxil ola bilərsiniz.",
      "Daxil olanda Şəxsi Kabinet açılır: imtahanlar, nəticələr və menyu buradadır.",
      "Admin sizə şifrə veribsə, o birdəfəlikdir: ilk girişdə özünüzə yeni şifrə seçməlisiniz.",
    ],
    notes: [
      "Şifrəni unutmusunuzsa, giriş səhifəsində «Şifrəni unutmusunuz?» linkinə basın: poçtunuza 1 saatlıq sıfırlama linki gələcək.",
      "Telefondan da istifadə etmək olar: menyu sağ yuxarıdakı ☰ düyməsindədir.",
    ],
  } },
  { show: student, section: {
    id: "exams", title: "İmtahan vermək", where: "Kabinet → İmtahanlar",
    steps: [
      "Kabinetdə qrupunuz üçün açılmış bütün imtahanlar görünür. Hər birinin yanında sual sayı, vaxt limiti və (varsa) başlama/bitmə vaxtı yazılıb.",
      "«İmtahana başla» düyməsini basın. Vaxt limiti varsa, sayğac yuxarıda görünür.",
      "Sualları istənilən ardıcıllıqla cavablaya bilərsiniz: soldakı nömrələrə və ya «Növbəti / Əvvəlki» düymələrinə basın.",
      "Bitirəndə «Bitir» düyməsini basın. Vaxt bitəndə imtahan özü təhvil verilir: o ana qədər seçdiyiniz cavablar sayılır.",
    ],
    notes: [
      "Hər imtahanı yalnız bir dəfə vermək olar.",
      "Eyni anda bir yarımçıq imtahan ola bilər: əvvəlcə onu bitirin, sonra o birinə başlayın.",
      "«Hələ başlamayıb» yazılırsa, imtahan vaxtı gələndə açılacaq.",
      "Vaxt imtahana başladığınız andan gedir və DAYANMIR: səhifəni bağlasanız da, «Sonra davam et» basıb çıxsanız da saat işləyir. Vaxt bitəndə imtahan saxlanmış cavablarla özü bağlanır. İmtahanın bitmə vaxtı varsa, imtahan ən gec onda bağlanır.",
      "Səhifə təsadüfən bağlansa cavablar itmir: kabinetdən «Davam et» ilə qayıdın. Hər çıxış müəllimə görünür.",
      "Cavablandırmadığınız sual bal vermir və nəticədə «Cavablandırılmayıb» kimi ayrıca göstərilir (səhv sayılmır, amma bal da gətirmir).",
      "Müəllim imtahanı dayandıra bilər: o ana qədərki cavablar qeydə alınır. Lazım olsa, müəllim imtahanı əlavə vaxtla yenidən açır: köhnə cavablarınız yerində olur, düzəldib yenidən təhvil verirsiniz, nəticə yenilənir.",
      "İmtahan tam ekranda keçirilir (ilk klikdə açılır, yuxarıdakı «⛶ Tam ekran» düyməsi ilə də). Tam ekrandan çıxmaq, başqa tab-a keçmək və kopyalama cəhdi qeydə alınır, müəllim bunları görür.",
      "Sualı oxumadan çox tez (3 saniyədən az) cavablamaq da qeyd olunur.",
    ],
  } },
  { show: student, section: {
    id: "scoring", title: "Bal necə hesablanır",
    steps: [
      "Hər imtahan 100 bal üzərindən qiymətləndirilir. Hər sualın öz balı var: çətin sual daha çox bal gətirir.",
      "Çox cavablı suallarda qismən bal verilə bilər: yanlış seçim düzgün seçimin balını azaldır.",
      "Hər imtahanın öz keçid faizi var (imtahan kartında yazılır, adətən 70%). Ondan yuxarı nəticə «Keçdi» sayılır.",
    ],
  } },
  { show: student, section: {
    id: "results", title: "Nəticəyə baxmaq, PDF və sertifikat", where: "Kabinet → Keçmiş nəticələr → Detallı bax",
    steps: [
      "İmtahandan sonra hər sualda sizin cavabınız, düzgün cavab, aldığınız bal görünür.",
      "Səhv cavablarda qısa izahat və mövzunun hansı mühazirədə olduğu yazılır: ətraflı öyrənmək üçün həmin dərsə baxın.",
      "«Nəticəni PDF yüklə» düyməsi nəticəni fayl kimi yükləyir.",
      "Keçid həddini keçəndə «Sertifikat yüklə» düyməsi görünür. Sertifikatın altındakı link ilə onun əsl olduğunu hər kəs yoxlaya bilər.",
    ],
  } },
  { show: student, section: {
    id: "graded", title: "İmtahanlarım (fərdi imtahanlar)", where: "Menyu → İmtahanlarım",
    steps: [
      "Müəllim sizə fərdi imtahan təyin edibsə, burada görünür.",
      "Açıq və kod suallarını müəllim özü yoxlayır, nəticə yoxlamadan sonra burada açılır.",
    ],
  } },
  { show: student, section: {
    id: "student-other", title: "Materiallar, sorğular, rəylər, mesajlar",
    steps: [
      "Materiallar: müəllimin paylaşdığı dərs materialları.",
      "Sorğular: yeni sorğu gələndə menyuda qırmızı rəqəm, kabinetdə xəbərdarlıq və 🔔 bildirişi görünür. Cavabı sonra «Cavabı dəyiş» ilə dəyişə bilərsiniz; müəllim icazə veribsə, «Nəticələr» düyməsi ilə ümumi nəticəni görürsünüz.",
      "Rəylər: öz müəlliminizə qiymət və şərh yazın, müəllimin sizə yazdığı rəyləri oxuyun.",
      "Mesajlar: öz qrupunuzdakı tələbələr, müəlliminiz və admin ilə yazışma. Bildirişlər zəng (🔔) işarəsindədir.",
      "Materiallar və imtahanlar yalnız öz qrupunuz üçün (və ümumi) olanlardır.",
      "Məlumatlarım: adınızı, qrupunuzu və şifrənizi dəyişin.",
    ],
  } },

  // ── staff ───────────────────────────────────────────────────
  { show: (r) => isStaff(r), section: {
    id: "panel", title: "Panelə giriş", where: "Daxil ol → Admin Panel",
    steps: [
      "Daxil olanda birbaşa panel açılır. Yuxarı sətirdə Mesajlar və Çıxış, altında bölmələr var.",
      "Bölmələr rolunuza görə görünür: görmədiyiniz bölmə sizin rolunuza aid deyil.",
    ],
  } },
  { show: canAssignRoles, section: {
    id: "roles", title: "Rollar və icazələr", where: "Panel → İstifadəçilər → Rollar",
    steps: [
      "Cədvəldə hər rol üçün nəyi edə biləcəyini işarələyin və «Saxla» basın. Dəyişiklik bir neçə saniyəyə hamı üçün qüvvəyə minir.",
      "Admin həmişə hər şeyi edə bilər: bu sütun dəyişdirilmir.",
      "«Tələbə: öz qrupundan kənar» bölməsində tələbəyə əlavə icazə verin: başqa qruplara yazmaq, istənilən müəllimə rəy, bütün materiallar.",
      "«Standarta qaytar» ilkin qaydaları geri gətirir (saxlamaq lazımdır).",
    ],
  } },
  { show: canViewStudents, section: {
    id: "users", title: "İstifadəçilər", where: "Panel → İstifadəçilər",
    steps: [
      "Tələbələri ada, qrupa, müəllimə və statusa görə axtarın.",
      "Yeni qeydiyyatdan keçən tələbə «Gözləyir» statusunda olur.",
      "«⬆ Excel-dən idxal»: Ad Soyad, E-poçt, Qrup, Şifrə sütunlu .xlsx/.csv faylı seçin, «Yoxla» ilə xətaları görün, sonra «Yarat». Boş şifrə avtomatik yaradılır; şifrələri dərhal «Şifrələri yüklə» ilə götürün: sonra görünmür.",
      "Toplu keçid: tələbələrin solundakı qutuları işarələyin (başlıqdakı qutu səhifədəkilərin hamısını seçir), aşağıdakı paneldə qrupu seçib «Qrupa keçir» basın.",
    ],
  } },
  { show: canApproveStudents, section: {
    id: "approve", title: "Tələbəni təsdiqləmək və bloklamaq", where: "Panel → İstifadəçilər",
    steps: [
      "«Gözləyir» statusundakı tələbənin yanında «Təsdiqlə» düyməsini basın: bundan sonra o, daxil ola bilər.",
      "Lazım olsa «Blokla» ilə girişi bağlayın.",
    ],
    notes: ["Müəllim yalnız öz tələbələrini görür və idarə edir."],
  } },
  { show: canManageUsers, section: {
    id: "users-admin", title: "İstifadəçiləri idarə etmək (admin)", where: "Panel → İstifadəçilər",
    steps: [
      "Tələbə və ya işçi yaradın, redaktə edin, rol təyin edin, şifrəsini dəyişin. Adminin verdiyi şifrə birdəfəlikdir: istifadəçi növbəti girişdə onu öz şifrəsi ilə əvəz etməlidir.",
      "Silmə hesabı deaktiv edir: səbəb yazılır, nəticələr itmir.",
      "«Giriş» düyməsi tələbənin kabinetini onun gözü ilə yeni tab-da açır («Admin görünüşü»). Brauzerdə giriş bütün tablar üçün ortaqdır: geri qayıtmaq üçün tələbə menyusundakı «← Admin-ə qayıt» düyməsinə basın.",
      "Online: son 5 dəqiqədə aktiv olanlar. Fəaliyyət: kim nə etdiyinin jurnalı.",
    ],
  } },
  { show: canManageQuestions, section: {
    id: "questions", title: "Suallar", where: "Panel → İmtahan → Suallar",
    steps: [
      "«+ Sual əlavə et»: mətn, növ (tək / çox cavab), variantlar, düzgün cavab(lar), bal, kateqoriya.",
      "İzahat: imtahandan sonra tələbəyə göstərilən qısa izah. Sonuna «(Mühazirə N)» yazın ki, tələbə dərsə baxsın.",
      "Oxşar qrup: eyni qrupdakı suallardan bir tələbəyə yalnız biri düşür. Belə hər tələbə fərqli, amma bərabər çətinlikdə sual alır.",
      "Sualları seçib «İmtahana əlavə et», «Kateqoriya dəyiş» və ya «Müəllimə təhkim et» edə bilərsiniz.",
    ],
  } },
  { show: canUploadQuestions, section: {
    id: "csv", title: "Sualları CSV ilə yükləmək", where: "Panel → İmtahan → Suallar → CSV İdxal",
    steps: [
      "«CSV Şablon» ilə nümunə faylı yükləyin, sualları ona doldurun.",
      "«CSV İdxal» ilə faylı seçin. Mətni eyni olan sual yenilənir, yeni sual əlavə olunur: dublikat yaranmır.",
    ],
  } },
  { show: canManageExams, section: {
    id: "exam-create", title: "İmtahan yaratmaq", where: "Panel → İmtahan → İmtahanlar → + İmtahan əlavə et",
    steps: [
      "Başlıq yazın və qrup seçin (boş = bütün qruplar).",
      "«Tələbələr»: imtahanı qrupdakı bir və ya bir neçə tələbəyə ayrıca göndərmək üçün onları seçin. Boş qalsa, bütün qrup görür.",
      "«Suallar hansı qrupdan götürülsün» siyahısından ISTQB, Automation və s. seçin, seçilən qrupun bütün sualları imtahana düşür. Tək-tək sual üçün siyahıdakı «Suallar» düyməsindən istifadə edin.",
      "Keçid faizi (standart 70%): bu faizdən yuxarı nəticə «Keçdi» sayılır və sertifikat verilir. Sonradan dəyişsəniz, köhnə nəticələr də yeni faizlə göstərilir.",
      "Vaxt limiti (dəqiqə) və hər tələbəyə düşən sual sayını yazın. Məsələn, 98 suallıq bazadan 30 sual: hər tələbəyə oxşar qruplardan 30 fərqli sual düşür.",
      "Başlama və bitmə vaxtı: tələbə yalnız bu aralıqda başlaya bilər. Boş qalsa, dərhal açıqdır və limitsiz qalır.",
      "«Aktiv» işarəsi imtahanı tələbələrə göstərir. «Sualları/Variantları qarışdır» hər tələbəyə fərqli ardıcıllıq verir.",
      "Canlı imtahanlar (İmtahan → Canlı imtahanlar): kim imtahandadır, kim səhifəni bağlayıb çıxıb («Çıxıb · saat»), neçə suala cavab verib, nə qədər vaxtı qalıb. «Dayandır» imtahanı o ana qədərki cavablarla dərhal bağlayır.",
      "Vaxt serverdə sayılır: başlama + vaxt limiti, amma imtahanın bitmə vaxtından gec yox. Səhifə bağlansa da vaxt gedir, vaxt bitəndə imtahan saxlanmış cavablarla özü bağlanır. Vaxtdan sonra göndərilən cavablar qəbul olunmur.",
      "Yenidən açmaq: nəticə səhifəsində «Yenidən aç» → dəqiqə yazın (məs. 10). Tələbə köhnə cavabları ilə imtahana qayıdır, düzəldib təhvil verir, eyni nəticə yenilənir. Açıq qaldığı müddətdə tələbə öz nəticəsini (düzgün cavabları) görə bilmir. Diqqət: tələbə əvvəl nəticəni görübsə, düzgün cavabları artıq bilir.",
      "Düzgün cavablar nə vaxt görünsün: standart «İmtahan hamı üçün bitəndən sonra»: bitmə vaxtı keçəndə və ya imtahanı deaktiv edəndə açılır, o vaxta qədər tələbə yalnız balını görür (cavabları yoldaşına ötürə bilməsin). «Təhvil verən kimi» və «Heç vaxt» da seçmək olar.",
      "Bir imtahan bir cihazda: tələbə imtahanı açdığı cihazda davam edir. Başqa telefon/kompüterdən eyni hesabla açmaq olmur, cəhd «Canlı imtahanlar»da qırmızı görünür. Tələbə cihazı həqiqətən dəyişməlidirsə: «Dayandır», sonra nəticədə «Yenidən aç».",
      "Oxşar cavablar (Analitika → Oxşar cavablar): bir imtahanda eyni suallarda eyni səhv variantı seçən tələbə cütləri. Köçürmənin sübutu deyil, baxmaq üçün işarədir. Açıq suallarda cavab sadəcə açar sözlərin siyahısıdırsa, qiymətləndirmədə «Açar söz doldurma şübhəsi» çıxır.",
      "Nəticədə cavablandırılmayan suallar «Cavablandırılmayıb» kimi səhvlərdən ayrı göstərilir; nəzarət kartında səhifədən çıxma sayı və imtahanın necə bağlandığı (vaxt bitdi / müəllim dayandırdı) yazılır.",
      "Mühazirə seçimi: sual qrupunu (ISTQB, Automation…) seçəndə onun mühazirələri çıxır. Yalnız keçdiyiniz mühazirələri saxlayın: suallar ancaq onlardan düşür. Sual sayı yazılıbsa, hər tələbəyə hər seçilən mühazirədən bərabər sayda sual düşür (məs. 5 mühazirə, 10 sual → hər birindən 2). Yeni mühazirə keçdikcə imtahanı redaktə edib onu da seçin.",
      "«Çətinliyə görə bərabər payla»: hər tələbəyə eyni sayda asan, orta və çətin sual düşür (10 sualda 3 + 4 + 3). Sual sayı yazılanda işləyir; bir səviyyədə sual çatmasa, qalanı digərlərindən tamamlanır.",
      "«Suallar» düyməsi ilə imtahana sual əlavə edin və ya çıxarın.",
    ],
    notes: [
      "Bir qrupa bir neçə imtahan qoymaq olar: eyni və ya fərqli mövzudan, eyni və ya fərqli vaxtda.",
      "Hər tələbə hər imtahanı bir dəfə verir. Bal həmişə 100 üzərindən hesablanır.",
    ],
  } },
  { show: canViewResults, section: {
    id: "staff-results", title: "Nəticələr", where: "Panel → Nəticələr",
    steps: [
      "Nəticələri ada, qrupa, imtahana və keçdi/kəsildi statusuna görə süzün.",
      "«Detallı» hər sualda tələbənin cavabını, düzgün cavabı və balı göstərir. Oradan nəticə PDF-ini və sertifikatı yükləmək olar.",
      "«İmtahan nəzarəti» bloku tab dəyişmə, tam ekrandan çıxma, kopyalama cəhdi və çox sürətli cavabları göstərir. Siyahıda belə nəticənin yanında «⚠ N» nişanı olur. Bunlar siqnaldır, sübut deyil.",
      "«Sil» nəticəni silir: tələbə həmin imtahanı yenidən verə bilər.",
    ],
  } },
  { show: canExportResults, section: {
    id: "export", title: "Hesabat yükləmək", where: "Panel → Nəticələr",
    steps: ["«Excel Export» və «PDF Export» bütün nəticələri bir fayla çıxarır."],
  } },
  { show: canViewAnalytics, section: {
    id: "analytics", title: "Analitika", where: "Panel → Nəticələr → Analitika",
    steps: ["İstifadəçi statistikası, aktiv və online istifadəçilər, son 30 günün fəaliyyəti."],
  } },
  { show: canViewAnalytics, section: {
    id: "question-stats", title: "Sual analitikası", where: "Panel → Nəticələr → Sual analitikası",
    steps: [
      "Hər sual üçün neçə faiz səhv cavablandırıldığı və hər variantı neçə nəfərin seçdiyi görünür.",
      "İşarələr (ən azı 5 cavabdan sonra): «Çox çətin» (70%+ səhv), «Çaşdırıcı variant» (səhv variant düzgündən çox seçilir), «Çox asan», «Çox boş buraxılır».",
      "«Yalnız problemli suallar» ilə yoxlanmalı sualları süzün, «Sualı aç» ilə düzəldin.",
    ],
    notes: ["Müəllim yalnız öz tələbələrinin cavablarını görür."],
  } },
  { show: canManageGroups, section: {
    id: "groups", title: "Qruplar", where: "Panel → İstifadəçilər → Qruplar",
    steps: ["Yeni qrup yaradın, adını dəyişin, hər qrupda neçə tələbə olduğuna baxın."],
  } },
  { show: canManageMaterials, section: {
    id: "materials", title: "Materiallar", where: "Panel → Məzmun → Materiallar",
    steps: ["Material əlavə edin, bir və ya bir neçə qrup seçin (boş = hamı) və göstərilmə tarixlərini qoyun."],
  } },
  { show: canSendNotifications, section: {
    id: "notify", title: "Bildirişlər", where: "Panel → Məzmun → Bildirişlər",
    steps: ["Bildirişi hamıya, bir neçə qrupa və ya bir neçə istifadəçiyə birdən göndərin. Tələbə onu 🔔 işarəsində görür."],
  } },
  { show: canManageAds, section: {
    id: "ads", title: "Elanlar", where: "Panel → Məzmun → Elanlar",
    steps: ["Kabinetin yuxarısında görünən elanı yaradın, hədəf rolu və ya qrupları seçin (qrup seçilsə, yalnız o qrupların tələbələri görür), aktiv/deaktiv edin."],
  } },
  { show: canManageForms, section: {
    id: "forms", title: "Sorğular", where: "Panel → Rəy → Sorğular",
    steps: [
      "Tək seçimli, çox seçimli və ya açıq suallı sorğu yaradın. «Kimə» sahəsində bir və ya bir neçə qrup seçin; boş qalsa, müəllimin sorğusunu öz tələbələri, adminin sorğusunu bütün tələbələr görür.",
      "«Redaktə» ilə başlığı, sualları və qrupları dəyişin. Cavablara «Cavablar» düyməsi ilə baxın.",
      "«Nəticələri tələbələrə göstər» seçilsə, cavab verən tələbə hər sualın ümumi nəticəsini görür (adlar göstərilmir). Yeni və ya yenidən aktiv edilən sorğu barədə tələbələrə bildiriş gedir.",
    ],
  } },
  { show: (r) => isStaff(r) && canGiveFeedback(r), section: {
    id: "feedback", title: "Rəylər", where: "Panel → Rəy → Rəylər",
    steps: ["Tələbələrin rəyləri və orta qiymət burada görünür."],
  } },
  { show: (r) => isStaff(r), section: {
    id: "messages", title: "Mesajlar", where: "Yuxarı sətir → Mesajlar",
    steps: [
      "Soldan istifadəçi seçib yazışın. Oxunmamış mesajların sayı menyuda görünür.",
      "Yalnız öz mesajınızı redaktə edə və ya silə bilərsiniz (admin də başqasının mesajını dəyişə bilməz).",
    ],
  } },
];

export function guideFor(role: string): GuideSection[] {
  return RULES.filter((r) => r.show(role)).map((r) => r.section);
}
