# QA Exam Portal — Tam Sənədləşmə (v23)

> **Canlı:** https://exam-portal-nine-azure.vercel.app  
> **Repo:** GitHub — Ehtimad/qa-exam-portal  
> **Son versiya:** v17 — Sual kateqoriyaları, sürətli DB init, imtahan növü seçimi sadələşdi

---

## Changelog

### v23 (2026-12-24) — Sorğu bildirişi, birdəfəlik şifrə
- Pəncərələr (imtahan, istifadəçi, sorğu) ekrana sığır və içində sürüşür.
- Yeni sorğu: tələbə menyusunda qırmızı say, kabinetdə xəbərdarlıq, 🔔 bildirişi (`lib/surveys.ts` → `announceSurvey`).
- Tələbə sorğu cavabını dəyişə bilir (aktiv sorğuda ikinci göndəriş birincini əvəz edir).
- `teacher_forms.show_results`: seçilsə, cavab verən tələbə ümumi nəticəni görür (adsız).
- `users.must_change_password`: admin yaratdığı və ya redaktədə təyin etdiyi şifrə birdəfəlikdir; istifadəçi `/auth/change-password` səhifəsində yenisini seçməyincə başqa səhifəyə keçə bilmir.
- Bot qoruması: Cloudflare Turnstile (pulsuz) qeydiyyat, giriş və «şifrəni unutdum» formalarında (`lib/captcha.ts`, `components/Captcha.tsx`). `NEXT_PUBLIC_TURNSTILE_SITE_KEY` və `TURNSTILE_SECRET_KEY` ikisi də olanda işə düşür; biri yoxdursa, yoxlama sönülüdür. «Admin-ə qayıt» və «istifadəçi kimi giriş» tokenlə gedir, yoxlamaya düşmür.
- Fırıldağa qarşı (v26): balda eyni variant bir dəfə sayılır, sual başına bal maksimumu keçmir (`cleanExamAnswers`, `lib/scoring.ts`); sessiyasız köhnə təhvil (`/api/exam/submit` aktiv sessiya olmadan) 404, `/api/exam/abandon` 410. Cavabların göstərilməsi `exams.reveal_answers`: `end` (standart; bitmə vaxtı keçəndə və ya imtahan deaktiv olanda), `submit`, `never` (`lib/answer-reveal.ts`; tələbə səhifəsi və PDF). Bir sessiya bir cihaz: `POST /api/exam/claim` httpOnly `exam_device` cookie-si ilə `exam_sessions.device_id` + `start_ip` bağlayır, başqa cihazdan saxla/təhvil 423, `proctor.otherDevice` sayılır, `exam.other_device` loqu (`lib/exam-device.ts`); köçürmək üçün müəllim «Dayandır» + yenidən aç. `/admin/similar-answers`: eyni səhv variantları seçən cütlər (`lib/answer-similarity.ts`). Açıq sualda açar söz doldurma xəbərdarlığı (`stuffingSuspect`, `lib/graded.ts`). Giriş limiti IP+e-poçt 10, IP 100, e-poçt 50 / 15 dəq. Yeni şifrə ən az 8 simvol, yayımlanmış şifrələr qadağandır (`lib/password-rules.ts`). Sessiya 7 gün. Qrup bildirişləri `private-group-{id}` kanalında. Standart admin yoxdur: ilk admin yalnız `ADMIN_EMAIL` + 10+ simvollu `ADMIN_PASSWORD` ilə; canlıda `admin@exam.local` girişi bağlıdır, yayımlanmış şifrə ilə işçi girişi rədd edilir, tələbə isə şifrəni dərhal dəyişməyə yönləndirilir (`lib/blocked-logins.ts`; lokal üçün `ALLOW_DEMO_LOGINS=1`). Silinmiş/bloklanmış/rolu dəyişmiş hesabın köhnə cookie-si `/api/session/reset` ilə təmizlənir.
- İmtahan vaxtı (v25): sessiyada `deadline_at` = başlama + limit, `exams.ends_at`-dan gec yox (`lib/exam-deadline.ts`). Saat səhifə bağlananda dayanmır. Vaxtı keçən sessiyalar saxlanmış cavablarla bağlanır (`closeExpired`, `lib/exam-finish.ts`): tələbə kabinetə/imtahana girəndə, admin nəticələrə və «Canlı imtahanlar»a baxanda. Vaxtdan 60 san sonra gələn cavablar qəbul olunmur. Bütün təhvillər `finishSession`-dan keçir (bir dəfə; `closedBy`: time | staff proctor JSON-da). Səhifədən çıxış `left_at` + `proctor.pageExits` (yalnız serverdə sayılır). Admin: `/admin/live`, `POST /api/admin/exam-sessions/[id]/stop`, `POST /api/admin/results/[id]/reopen {minutes}`: yeni sessiya `reopen_attempt_id` ilə, təhvil həmin cəhdi yeniləyir; açıq olduqca tələbə nəticəni və PDF-i görmür. Cavablandırılmayan suallar `status: "unanswered"` (0 bal, səhvdən ayrı göstərilir).
- Mühazirə seçimi: imtahan formasında hər sual qrupunun mühazirələri ayrıca seçilir (`addTopics`/`removeTopics`, açar «Kateqoriya|mühazirə», `applyExamTopics`). Sual sayı yazılan imtahanda seçim hər mühazirəyə bərabər paylanır (`lectureTargets`), çətinlik balansı mühazirənin içində işləyir. CSV idxalında mühazirə oxşar qrupun «L3 · …» önəkindən götürülür; köhnə idxallar başlanğıcda avtomatik düzəlir. Yenilənən sualın çətinliyi artıq «orta»ya qaytarılmır.
- v24: qeydiyyat/unutdum/yenidən göndər formalarına IP limiti (10 dəq-də 3; 1 dəq-də 3-dən çox → IP 1 saat bloklanır, `publicFormLimit`); imtahanda çətinlik balansı (`exams.balance_difficulty`, `pickQuestions(..., balance)`); proctoring (`exam_sessions/exam_attempts.proctor` JSON: tam ekrandan çıxma, kopyalama, <3 san cavab; `lib/proctor.ts`); sual analitikası (`/admin/question-stats`, `lib/question-stats.ts`); Excel/CSV-dən tələbə idxalı (`/api/admin/users/import`, əvvəl `mode=check`) və toplu qrup keçidi (`/api/admin/users/bulk-group`); şifrəni unutdum (`/auth/forgot`, `/auth/reset`, 1 saatlıq link) və qeydiyyatda e-poçt təsdiqi (`/auth/confirm`, 7 gün). Linklərdə yalnız tokenin SHA-256-sı saxlanır. Məktublar Gmail SMTP ilə (SMTP_HOST/SMTP_USER/SMTP_PASS); qoşulmayıbsa, təsdiq addımı ötürülür və «unutdum» adminə yönləndirir.
- Təhlükəsizlik: Pusher yalnız istifadəçinin öz `private-user-<id>` kanalına icazə verir; admin rolunu yalnız admin verir/dəyişir; işçi hesabına yalnız admin keçir; müəllim yalnız öz tələbəsinin nəticəsini görür; öz-özünə qeydiyyatdan keçən müəllim təsdiq gözləyir; tələbə qrupunu özü dəyişə bilmir; bloklanan/silinən hesabın sessiyası 1 dəqiqədə bağlanır; e-poçt böyük-kiçik hərfdən asılı deyil; qeydiyyata IP limiti (15 dəq-də 5); təhlükəsizlik başlıqları (`next.config.ts`).
- Keçid faizi hər imtahanda ayrıca (`exams.pass_pct`, standart 70) təyin olunur və redaktə edilir; nəticələr, PDF, sertifikat, eksport həmin imtahanın faizini götürür (`lib/pass.ts`). Rollar səhifəsindəki ümumi faiz çıxarıldı.
- «Giriş» (istifadəçi kimi) tabı dərhal açır; tələbə görünüşündə «← Admin-ə qayıt» düyməsi admin hesabına qaytarır. `INIT_VERSION` = v23-1.

### v22 (2026-12-24) — Çoxlu hədəf, sorğu redaktəsi, fərdi imtahan
- Mesajı yalnız yazan şəxs redaktə və ya silə bilər (admin də başqasının mesajını dəyişmir).
- Sorğular redaktə olunur və bir neçə qrupa göndərilir (`teacher_forms.target_groups`); boş = müəllimin öz tələbələri / adminin sorğusu hamıya. Siyahıda sual sayı düzgün göstərilir.
- Bildiriş bir neçə qrupa və ya bir neçə istifadəçiyə birdən göndərilir (hər hədəfə ayrıca qeyd).
- Elan (`advertisements.target_groups`) və material (`materials.target_groups`) bir neçə qrupa verilir; köhnə tək `group_id` də işləyir.
- Klassik imtahan qrup daxilində seçilmiş tələbələrə yönləndirilə bilər (`exams.target_users`).
- Hədəf siyahıları JSON mətn kimi saxlanılır (`lib/targets.ts`). `INIT_VERSION` = v21-1.
- Pusher açarı yoxdursa və ya xidmət cavab vermirsə, mesaj/bildiriş sorğusu artıq xəta vermir (`lib/pusher.ts`).

### v21 (2026-12-24) — Rollar, keçid faizi, tələbə öz qrupunda
- **Panel → Rollar** (yalnız admin): hər rolun icazələri cədvəldə seçilir, `app_meta.role_permissions`-da saxlanır (`lib/permissions.ts` — siyahı və standartlar, `lib/settings.ts` — 10 s keş). Admin həmişə hər şeyi edir. `auth()` hər sorğuda icazələri yeniləyir, bütün `can…()` yoxlamaları onları istifadə edir.
- **Keçid faizi** eyni səhifədən təyin olunur (`app_meta.pass_pct`, standart 70): nəticələr, PDF, sertifikat, yoxlama linki, Excel/PDF eksport, ana səhifə.
- Tələbə standart olaraq yalnız öz qrupundakı tələbələrə, öz müəlliminə və adminə yazır (`lib/scope.ts`); rəyi yalnız öz müəlliminə verir (`/api/user/feedback-teachers`); materiallar və bildirişlər qrupa bazadakı cari qrupla süzülür. Əlavə icazələr Rollar səhifəsinin «Tələbə» bölməsindədir.
- Silinən qrup daha geri qayıtmır: başlanğıcda `users.group_name`-dən qrup yaradan kod silindi, qrup silinəndə istifadəçilərdəki ad da təmizlənir, ad dəyişəndə yenilənir.
- İmtahan formasında sual qrupları axtarışlı dropdown-dur (`components/MultiSelect.tsx`).

### v20 (2026-12-24) — PDF-lər və təlimat
- Nəticə PDF-i, sertifikat və admin «PDF Export» yeni şriftlə (Source Sans Pro, Noto Serif; `lib/pdf/`) çəkilir: ə, ı, ş, ğ, İ artıq qırılmır.
- Nəticə PDF-i: başlıq, xülasə kartları, keçid həddi xətti, hər sual ayrıca blokda (cavab, düzgün cavab, bal, izahat), səhifə nömrələri.
- Sertifikat yeni dizaynda; imtahanın adı yazılır, yoxlama linki kliklənir.
- Təlimat səhifəsi: tələbə `/help`, panel `/admin/help`. Hər rol yalnız öz icazələrinə uyğun bölmələri görür (`lib/guide.ts`, `lib/rbac.ts` ilə eyni yoxlamalar). Admin başqa rolların təlimatına da baxa bilər.

### v19 (2026-12-24) — Bir qrupa bir neçə imtahan
- Bir qrupda eyni anda və ya fərqli vaxtlarda bir neçə klassik imtahan aktiv ola bilər. Tələbə **hər imtahanı bir dəfə** verir (əvvəl ümumiyyətlə bir cəhd var idi).
- İmtahanın yeni sahələri **Başlama** və **Bitmə** (`exams.starts_at`, `ends_at`): tələbə yalnız bu aralıqda başlaya bilər. Boş = limitsiz.
- Kabinetdə imtahanlar siyahısı: başla / davam et / iştirak etdiniz / hələ başlamayıb. Eyni anda bir yarımçıq imtahan ola bilər.
- `exam_id`-siz köhnə nəticə, o vaxt mövcud olan imtahanlar üçün «iştirak etdi» sayılır.
- Admin menyusu iki sətir: başlıq + Mesajlar + Çıxış, altında bölmə tabları. Nəticələrdə «İmtahan» sütunu və filtri, orta nəticə faizlə.
- Tarixlər Bakı vaxtı ilə göstərilir.

### v18 (2026-12-24) — 100 ballıq sistem və oxşar sual qrupları
- Klassik imtahanın nəticəsi həmişə 100 üzərindən hesablanır: tələbəyə düşən sualların balları 100-ə miqyaslanır. Köhnə nəticələr öz şkalasında (məs. /500) qalır.
- Sualın yeni sahəsi **Oxşar qrup** (`questions.similar_group`): eyni qrupdakı suallardan bir tələbəyə yalnız biri düşür.
- İmtahanın yeni sahəsi **Hər tələbəyə düşən sual sayı** (`exams.question_count`): hər tələbəyə təsadüfi N oxşar qrupdan bir sual seçilir. Boş = bütün suallar (əvvəlki kimi).
- "Java QA Automation" kateqoriyası **Automation** adlanır (miqrasiya avtomatik).
- CSV-də yeni `similar_group` sütunu. id boş, mətn mövcud sualla eynidirsə, sual yenilənir, ikinci nüsxə yaranmır.
- Tələbə kabineti və imtahan səhifəsi imtahanın öz adını göstərir.
- Admin nəticə səhifəsi tələbənin həqiqətən gördüyü sualları (bazadan, qarışdırılmış variant sırası ilə) göstərir. Balın bir hissəsi alınan suallar ayrıca görünür.

### v17 (2026-12-24) — Sual kateqoriyaları və sürətli DB init
- **Sual kateqoriyası:** `questions.category` (default `ISTQB`). Suallar səhifəsində kateqoriya düymələri (filtr), cədvəldə sütun, formada sahə (siyahıdan seç və ya yeni yaz), toplu «Kateqoriya Dəyiş» (`POST /api/admin/questions/bulk-category`). CSV şablonunda son sütun `category` (boş = yeni sualda ISTQB, mövcud sualda dəyişməz). İmtahanın sual seçimi səhifəsində kateqoriya filtri.
- **Silinmiş suallar** (soft delete) Suallar siyahısında artıq görünmür.
- **initDatabase:** `app_meta.init_version` qeydi. Baza `INIT_VERSION`-dadırsa miqrasiyalar atlanır (2 sorğu), yalnız kiçik məlumat sinxronu (`syncData`) işləyir. Miqrasiya dəyişəndə `INIT_VERSION`-u artırın. Paralel çağırışlar bir icranı paylaşır. Seed suallar artıq hər dəfə üzərinə yazılmır: yalnız çatışmayanlar əlavə olunur, admin düzəlişləri qalır.
- **İstifadəçilər səhifəsi:** baza xətası olarsa admin əsl xəta mətnini görür (əvvəl «yenilənir» yazırdı), server log-una `[admin/users]` yazılır.
- **Yeni imtahan formasında «İmtahan tipi» yoxdur:** imtahan həmişə klassik yaranır. Boş və başlanmamış klassik imtahanın Suallar səhifəsində «Açıq suallı imtahana çevir» düyməsi var (`POST /api/admin/gexam/[id]/convert`): növ `graded` olur, qrup silinir, imtahan deaktiv olur. Sual bazasının «İmtahana əlavə et» siyahısında açıq suallı imtahanlar göstərilmir.
- **CSV idxal:** yeni format üstündür. Variant mətni «Single» olan sual artıq köhnə format kimi səhv tanınmır.

### v16 (2026-12-24) — Fərdi icazəli imtahanlar («graded»)
Köhnə ISTQB axını (`/exam`, `exams.kind = 'classic'`) olduğu kimi qalır. Yeni növ ayrıca işləyir.

**Admin/müəllim: «İmtahanlar» → «+ İmtahan Əlavə Et» → Növ: «Fərdi icazə · açıq suallar»**, sonra «Suallar · Giriş · Nəticələr»:
- **Suallar və cavablar:** JSON faylı yüklənir (suallar, cavab açarı, açıq suallar üçün meyarlar və model cavab). Cavab açarı yalnız bu səhifədə görünür; tələbəyə gedən heç bir cavabda yoxdur. Tələbə başlayandan sonra suallar dəyişdirilə bilmir (əvvəl cəhd silinməlidir).
- **Giriş icazəsi:** hər tələbəyə `İcazə yoxdur / Yalnız baxış / Yaza bilər`. İcazəsiz tələbə imtahanı nə siyahıda, nə linklə görür. Müəllim yalnız öz tələbələrinə icazə verə bilir.
- **Nəticələr:** status, vaxt, bölmə balları, cəmi, %, səviyyə, anti-cheat hadisələri. Sətrə basanda cavablar, meyarlara uyğunluq, avtomatik təklif, əl ilə yekun bal, müəllim qeydi və «Cəhdi sil» açılır. CSV export.
- **Nəticəni göndərmək yalnız admin əli ilə olur:** «portalda göstər» və ya «email göndər». Avtomatik heç nə getmir. Yoxlanmamış açıq cavabı olan tələbəyə göndərilmir.

**Qiymətləndirmə:**
- Tək seçim: düz = tam bal.
- Çox seçim: `max(0, düz − səhv) / düzlərin sayı × bal`.
- Açıq və kod sualları: meyarların çəkisinə görə qismən bal (0.5-ə yuvarlanır). Bu yalnız təklifdir; müəllim təsdiqləyir və ya dəyişir.
- Səviyyə: 85%+ Strong Junior · 70–84% Junior · 50–69% Intern · <50% Hazır deyil.

**Tələbə (`/exams`):** yalnız icazəsi olan imtahanlar görünür.
- Vaxt serverdə saxlanır (refresh dayandırmır) və taymer həmişə yuxarıda görünür.
- Suallar hər tələbədə bölmə daxilində, variantlar da qarışıq düzülür.
- Cavablar avtomatik saxlanır. Vaxt bitəndə imtahan özü təhvil verilir.

**Qoruma (brauzer səviyyəsində, 100% deyil):**
- Bloklanır: mətn seçimi, kopyalama, sağ klik, çap, Ctrl/Cmd+S/P/U, devtools qısayolları.
- Paste: adi cavablara bloklanır; kod cavablarına icazəlidir, amma hər paste sayılır.
- Tab/pəncərə dəyişəndə və screenshot qısayolunda suallar gizlənir, hadisə müəllimə göstərilir.
- Ekranda tələbənin emaili su nişanı kimi görünür.
- Telefonla şəkil çəkməyi heç bir sayt bloklaya bilməz; su nişanı və hadisə sayğacları bunun üçündür.

**Yeni cədvəllər:** `exam_items`, `exam_sections`, `exam_access`, `exam_runs`; `exams.kind`. Hamısı `init-db` ilə avtomatik yaranır (additive, `IF NOT EXISTS`).

**Yeni mühit dəyişənləri (yalnız email üçün; olmasa email düyməsi deaktivdir):**
`SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=<gmail>`, `SMTP_PASS=<Gmail App Password>`, `MAIL_FROM="QA Exam <gmail>"`.
Lokal test: `MAIL_TRANSPORT=json` (email göndərilmir, server loguna yazılır). `DB_DRIVER=pg` lokal Postgres üçündür; Vercel-də qoyulmur.

### v15 (2026-05-05)
- **3-yollu qeydiyyat:** "Tələbə / Müəllim / Digər" seçim düymələri. Müəllim qeydiyyatı zamanı qrup seçimi tələb olunmur; admin təsdiqi gözlənilir.
- **Müəllim qeydiyyatı:** `role = "teacher"`, `emailVerified = null` — admin aktivləşdirənə qədər giriş bloklanır.
- **Tələbə yaratma (müəllim):** Müəllim "/admin/users" panelindən "Tələbə Əlavə Et" düyməsi ilə öz tələbəsini yarada bilir. Yaradılan tələbə avtomatik müəllimə bağlanır.
- **Sual müəllimi (admin UI):** Sual add/edit modalında "Müəllim" dropdown-u — admin istənilən sualı istənilən müəllimə təyin edə bilir.
- **Toplu müəllim təyin etmə:** Suallar cədvəlindən çoxlu seçimdən sonra "Müəllimə Təhkim Et" → dropdown ilə müəllim seçilir → `POST /api/admin/questions/bulk-teacher`.
- **İstifadəçi filter (müəllim):** Admin users səhifəsindəki filter barına müəllim dropdown-u əlavə edildi.
- **CSV import — teacher sütunu:** Son sütun olaraq müəllim e-poçtu və ya ID qəbul edir. E-poçt varsa DB-dən ID-yə çevrilir.
- **CSV şablon:** `teacher` sütunu əlavə edildi; şablon sonda mövcud müəllimləri istinad kimi sıralayır.
- **Brute-force qorunması:** Login cəhdləri `login_rate_limits` cədvəlində izlənilir. 15 dəqiqədə 10 yanlış cəhddən sonra email bloklanır. Uğurlu giriş sayacı sıfırlayır.

### v14 (2026-05-05)
- **Dashboard izolyasiyası:** Müəllim admin dashboard-da yalnız öz tələbələrinin say/cəhd/son nəticə statistikasını görür.
- **Blok/İmpersonation məhdudiyyəti:** `UserRow`-a `canBlock` prop əlavə edildi — müəllim başqasını blok edə/impersonate edə bilməz.

### v13 (2026-05-04)
- **Müəllim məlumat izolyasiyası (tam):** Teacher yalnız öz yaratdığı sualları, imtahanları, materialları görür. `WHERE teacher_id = session.user.id` bütün resurslarda tətbiq edildi.
- **Soft Delete (hər yerdə):** `exams.deleted_at`, `questions.deleted_at`, `materials.deleted_at` — hard delete tamamilə ləğv edildi.
- **Ownership check pattern:** `getExamAndCheckOwnership()`, `getQAndCheckOwnership()`, `getMaterialAndCheckOwnership()` — 403 (özün deyil) vs 404 (tapılmadı) ayrımı.

### v12 (2026-05-04)
- **Multi-tenancy:** `teacher_id` sütunu `users` cədvəlinə əlavə edildi.
- **Qeydiyyat:** Tələbə qeydiyyatı zamanı müəllim seçimi. `/api/teachers` endpoint.
- **Rəy sistemi:** `feedbacks` cədvəli, `/admin/feedback`, `/dashboard/feedback`.
- **Sorğu modulu:** `teacher_forms` + `teacher_form_answers`. Açıq / tək seçim / çoxlu seçim növləri.
- **Real-time mesajlaşma:** Pusher ap2, private kanallar.
- **Bildiriş sistemi:** fərdi/qrup/hamıya, real-time bell ikonu.
- **Material planlaması:** start/end tarix, qrupa görə.

### v11 (2026-05-04)
- **Bulk select + exam assignment:** `POST /api/admin/questions/bulk-exam`.
- **Exam dropdown (Add/Edit modal):** multi-select dropdown + chip görünüşü.
- **CSV format sadələşdirildi:** `lecture_id` və `difficulty` şablondan silindi.

### v10–v6
- Exam multi-select, pagination, impersonation, PDF export, analitika, real-time arxitektura, fayl strukturu.

---

## 1. Texniki Stack

| Texnologiya | Versiya | Məqsəd |
|---|---|---|
| Next.js | 15.x | App Router, SSR/SSG |
| NextAuth | v5 beta | JWT autentifikasiya |
| Drizzle ORM | 0.38.x | Type-safe DB sorğuları |
| Neon PostgreSQL | Serverless | Əsas verilənlər bazası |
| Pusher Channels | — | Real-time mesajlaşma + bildirişlər |
| TailwindCSS | 3.x | UI stilləmə |
| jsPDF + autotable | — | PDF generasiyası |
| xlsx | — | Excel export |
| bcryptjs | — | Şifrə hashleme (cost=12) |
| zod | — | Schema validasiyası |

---

## 2. Rol Sistemi (RBAC)

### 2.1 Rollar

| Rol | Açıqlama | Admin panelə giriş |
|---|---|---|
| `student` | İmtahan verir, öz nəticəsinə baxır, materiallar, mesajlar | ❌ |
| `admin` | Tam sistemə nəzarət | ✅ Tam |
| `manager` | Suallar, qruplar, imtahanlar, nəticələr, materiallar, elanlar | ✅ Geniş |
| `reporter` | Yalnız nəticələr, analitika, export | ✅ Məhdud |
| `worker` | Sual yükləmə/import, sual idarəsi | ✅ Məhdud |
| `teacher` | Yalnız **öz** tələbələri/sualları/imtahanları/materialları/nəticələri | ✅ Məhdud |

### 2.2 İcazə Matriksi (v15)

| Funksiya | admin | manager | reporter | worker | teacher |
|---|---|---|---|---|---|
| İstifadəçiləri gör/idarə et | ✅ | ❌ | ❌ | ❌ | ✅ (yalnız öz tələbələri) |
| Tələbə yarat | ✅ | ❌ | ❌ | ❌ | ✅ (öz tələbəsi kimi) |
| Rol təyin et | ✅ | ❌ | ❌ | ❌ | ❌ |
| İstifadəçini blokla | ✅ | ❌ | ❌ | ❌ | ❌ |
| Impersonation | ✅ | ❌ | ❌ | ❌ | ❌ |
| Sualları idarə et | ✅ | ✅ | ❌ | ✅ | ✅ (yalnız öz sualları) |
| Sual müəllimsini dəyiş | ✅ | ❌ | ❌ | ❌ | ❌ |
| Toplu müəllim təyin et | ✅ | ❌ | ❌ | ❌ | ❌ |
| Sual import/şablon | ✅ | ✅ | ❌ | ✅ | ❌ |
| Qrupları idarə et | ✅ | ✅ | ❌ | ❌ | ❌ |
| İmtahanları idarə et | ✅ | ✅ | ❌ | ❌ | ✅ (yalnız öz imtahanları) |
| Nəticələri gör | ✅ | ✅ | ✅ | ❌ | ✅ (yalnız öz tələbələri) |
| Export (PDF/Excel) | ✅ | ✅ | ✅ | ❌ | ❌ |
| Materialları idarə et | ✅ | ✅ | ❌ | ❌ | ✅ (yalnız öz materialları) |
| Bildiriş göndər | ✅ | ✅ | ❌ | ❌ | ✅ (yalnız öz tələbəsinə, fərdi) |
| Elanları idarə et | ✅ | ✅ | ❌ | ❌ | ❌ |

### 2.3 `lib/rbac.ts` — Bütün helper funksiyalar

```typescript
isStaff(role)              // admin|manager|reporter|worker|teacher
canManageUsers(role)       // yalnız admin
canManageQuestions(role)   // admin|manager|worker|teacher
canManageGroups(role)      // admin|manager
canManageExams(role)       // admin|manager|teacher
canViewResults(role)       // admin|manager|reporter|teacher
canExportResults(role)     // admin|manager|reporter
canViewAnalytics(role)     // admin|manager|reporter
canUploadQuestions(role)   // admin|manager|worker
canDeleteUsers(role)       // yalnız admin
canAssignRoles(role)       // yalnız admin
canManageMaterials(role)   // admin|manager|teacher
canViewStudents(role)      // admin|manager|reporter|teacher
canSendNotifications(role) // admin|manager|teacher
canManageAds(role)         // admin|manager
```

---

## 3. Verilənlər Bazası Sxemi

Bütün migrasiyanlar `lib/init-db.ts`-də `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` ilə həyata keçirilir — **mövcud data heç vaxt silinmir**.

### `groups`
```sql
id TEXT PRIMARY KEY
name TEXT UNIQUE NOT NULL
created_at TIMESTAMPTZ
```

### `users`
```sql
id TEXT PRIMARY KEY
name TEXT
email TEXT UNIQUE NOT NULL
email_verified TIMESTAMPTZ
image TEXT
password TEXT                         -- bcrypt(cost=12) hash
role TEXT DEFAULT 'student'           -- student|admin|manager|reporter|worker|teacher
group_name TEXT                       -- legacy
group_id TEXT → groups(id)
teacher_id TEXT                       -- müəllim-tələbə bağlantısı (v12)
is_blocked BOOLEAN DEFAULT false
is_student BOOLEAN DEFAULT true
last_seen_at TIMESTAMPTZ             -- heartbeat (30s interval)
deleted_at TIMESTAMPTZ               -- soft delete tarixi
deletion_reason TEXT                 -- silmə səbəbi (admin məcburi)
created_at TIMESTAMPTZ
```

### `questions`
```sql
id INTEGER PRIMARY KEY
lecture_id INTEGER
text TEXT
type TEXT                             -- 'single' | 'multiple'
options TEXT                          -- JSON: string[]
correct_answers TEXT                  -- JSON: number[] (0-based)
difficulty TEXT                       -- 'easy' | 'medium' | 'hard'
points INTEGER
image_url TEXT
explanation TEXT                      -- imtahan bitdikdən sonra tələbəyə göstərilir
teacher_id TEXT                       -- sualın sahibi müəllim (v13); NULL = admin/global
deleted_at TIMESTAMPTZ               -- soft delete (v13)
created_at TIMESTAMPTZ
```

### `exams`
```sql
id TEXT PRIMARY KEY
title TEXT
group_id TEXT → groups(id)
time_limit_minutes INTEGER
is_active BOOLEAN DEFAULT false
shuffle_questions BOOLEAN DEFAULT true
shuffle_options BOOLEAN DEFAULT true
target_type TEXT DEFAULT 'all'        -- 'all' | 'student' | 'non-student'
teacher_id TEXT                       -- imtahanın sahibi müəllim (v13)
deleted_at TIMESTAMPTZ               -- soft delete (v13)
created_at TIMESTAMPTZ
```

### `exam_questions` *(M2M)*
```sql
exam_id TEXT → exams(id) ON DELETE CASCADE
question_id INTEGER → questions(id) ON DELETE CASCADE
PRIMARY KEY (exam_id, question_id)
```

### `exam_sessions`
```sql
id TEXT PRIMARY KEY
user_id TEXT → users(id) ON DELETE CASCADE
exam_id TEXT → exams(id)
question_order TEXT    -- JSON: number[]
option_orders TEXT     -- JSON: {[qId]: number[]}
answers TEXT DEFAULT '{}'
tab_switches INTEGER DEFAULT 0
elapsed_seconds INTEGER DEFAULT 0
started_at TIMESTAMPTZ
last_active_at TIMESTAMPTZ
status TEXT DEFAULT 'in_progress'
```

### `exam_attempts`
```sql
id TEXT PRIMARY KEY                  -- sertifikat ID kimi istifadə edilir
user_id TEXT → users(id) ON DELETE CASCADE
exam_id TEXT → exams(id)
answers TEXT
score DOUBLE PRECISION
max_score DOUBLE PRECISION
total_questions INTEGER
correct_answers INTEGER
tab_switches INTEGER DEFAULT 0
question_order TEXT
option_orders TEXT
duration INTEGER                     -- saniyə
started_at TIMESTAMPTZ
completed_at TIMESTAMPTZ
```

### `materials`
```sql
id TEXT PRIMARY KEY
title TEXT NOT NULL
content_url TEXT NOT NULL
group_id TEXT → groups(id)           -- NULL = bütün qruplar
start_date TIMESTAMPTZ DEFAULT NOW()
end_date TIMESTAMPTZ                 -- NULL = limitsiz
created_by TEXT → users(id)
deleted_at TIMESTAMPTZ               -- soft delete (v13)
created_at TIMESTAMPTZ
```

### `messages`
```sql
id TEXT PRIMARY KEY
sender_id TEXT → users(id) ON DELETE CASCADE
receiver_id TEXT → users(id) ON DELETE CASCADE
content TEXT NOT NULL
is_read BOOLEAN DEFAULT false
created_at TIMESTAMPTZ
```

### `notifications`
```sql
id TEXT PRIMARY KEY
user_id TEXT → users(id)             -- NULL = group/all bildirişi
group_id TEXT → groups(id)           -- NULL = all bildirişi
title TEXT NOT NULL
message TEXT NOT NULL
type TEXT DEFAULT 'all'              -- 'individual' | 'group' | 'all'
is_read BOOLEAN DEFAULT false
created_at TIMESTAMPTZ
```

### `advertisements`
```sql
id TEXT PRIMARY KEY
title TEXT NOT NULL
content TEXT NOT NULL
target_role TEXT DEFAULT 'all'
is_active BOOLEAN DEFAULT true
created_at TIMESTAMPTZ
```

### `feedbacks`
```sql
id TEXT PRIMARY KEY
from_id TEXT → users(id) ON DELETE CASCADE
to_id TEXT → users(id) ON DELETE CASCADE
rating INTEGER                        -- 1–5 ulduz
comment TEXT
created_at TIMESTAMPTZ
```

### `teacher_forms`
```sql
id TEXT PRIMARY KEY
teacher_id TEXT → users(id) ON DELETE CASCADE
title TEXT NOT NULL
questions TEXT                        -- JSON: [{text, type, options?}]
is_active BOOLEAN DEFAULT true
created_at TIMESTAMPTZ
```

### `teacher_form_answers`
```sql
id TEXT PRIMARY KEY
form_id TEXT → teacher_forms(id) ON DELETE CASCADE
student_id TEXT → users(id) ON DELETE CASCADE
answers TEXT                          -- JSON: string[]
created_at TIMESTAMPTZ
```

### `impersonation_tokens`
```sql
token TEXT PRIMARY KEY
admin_id TEXT → users(id) ON DELETE CASCADE
target_user_id TEXT → users(id) ON DELETE CASCADE
expires_at TIMESTAMPTZ
created_at TIMESTAMPTZ
```

### `activity_logs`
```sql
id TEXT PRIMARY KEY
actor_id TEXT → users(id) ON DELETE SET NULL
actor_email TEXT
action TEXT NOT NULL
target_type TEXT
target_id TEXT
details TEXT                          -- JSON
created_at TIMESTAMPTZ
```

### `login_rate_limits` *(v15 — brute-force qorunması)*
```sql
email TEXT PRIMARY KEY               -- lowercase email
attempts INTEGER NOT NULL DEFAULT 1
window_start TIMESTAMPTZ NOT NULL    -- pəncərənin başlanğıcı
```

---

## 4. Fayl Strukturu

```
exam-portal/
├── app/
│   ├── page.tsx                          # Ana səhifə (public, sertifikat yoxlama)
│   ├── layout.tsx
│   │
│   ├── auth/
│   │   ├── signin/page.tsx               # Giriş
│   │   ├── register/page.tsx             # Qeydiyyat (3-yollu: Tələbə/Müəllim/Digər)
│   │   └── impersonate/page.tsx          # Admin impersonation
│   │
│   ├── dashboard/
│   │   ├── page.tsx                      # Tələbə kabinetı
│   │   ├── materials/page.tsx            # Tələbə materialları
│   │   ├── feedback/page.tsx             # Rəy sistemi (tələbə)
│   │   └── results/[id]/page.tsx         # Detallı nəticə + PDF/sertifikat
│   │
│   ├── messages/
│   │   ├── page.tsx
│   │   └── MessagesClient.tsx
│   │
│   ├── exam/
│   │   ├── page.tsx
│   │   └── ExamClient.tsx
│   │
│   ├── admin/
│   │   ├── page.tsx                      # Dashboard (teacher-isolated stats)
│   │   ├── users/
│   │   │   ├── page.tsx                  # Teacher filter, Create button
│   │   │   ├── UserActions.tsx           # CreateUserModal (teacher dropdown), UserRow (canBlock)
│   │   │   ├── CreateUserButton.tsx      # teacherMode prop
│   │   │   └── UsersFilterBar.tsx        # Teacher filter dropdown (v15)
│   │   ├── questions/
│   │   │   ├── page.tsx                  # isAdmin + teachers props
│   │   │   └── QuestionsClient.tsx       # Teacher dropdown, bulk assign (v15)
│   │   ├── results/[id]/page.tsx
│   │   ├── exams/
│   │   ├── groups/
│   │   ├── analytics/
│   │   ├── online/page.tsx
│   │   ├── activity/page.tsx
│   │   ├── materials/
│   │   ├── notifications/
│   │   ├── advertisements/
│   │   ├── feedback/page.tsx             # Müəllim/admin rəy görünüşü
│   │   └── teacher-forms/               # Sorğu sistemi
│   │
│   └── api/
│       ├── auth/[...nextauth]/route.ts
│       ├── register/route.ts             # 3-yollu rol seçimi (v15)
│       ├── groups/route.ts
│       ├── teachers/route.ts             # Müəllim siyahısı (v12)
│       ├── admin/
│       │   ├── users/ [id]/ impersonate/ # teacher ownership check (v14)
│       │   ├── questions/
│       │   │   ├── route.ts
│       │   │   ├── [id]/route.ts         # teacherId field in PUT (v15)
│       │   │   ├── bulk-exam/route.ts
│       │   │   ├── bulk-teacher/route.ts # YENİ (v15)
│       │   │   ├── import/route.ts       # teacher sütunu (v15)
│       │   │   └── template/route.ts     # teacher sütunu (v15)
│       │   ├── exams/ [id]/
│       │   ├── groups/ [id]/
│       │   ├── materials/ [id]/
│       │   ├── notifications/
│       │   ├── advertisements/ [id]/
│       │   ├── results/ [id]/
│       │   └── export/
│       │
└── lib/
    ├── auth.ts                           # rate limit çağırışı (v15)
    ├── auth.config.ts
    ├── db.ts
    ├── init-db.ts                        # login_rate_limits cədvəli (v15)
    ├── schema.ts
    ├── rbac.ts
    ├── rate-limit.ts                     # YENİ (v15) — brute-force qorunması
    ├── pusher.ts
    ├── pusher-client.ts
    ├── scoring.ts
    └── questions.ts
```

---

## 5. Bütün Funksiyalar

### 5.1 Qeydiyyat Axışı (v15)

```
/auth/register
  ├── [Tələbə] → Qrup + Müəllim seç (məcburi)
  │              → emailVerified = null (admin/müəllim təsdiqi gözlənilir)
  │
  ├── [Müəllim] → Yalnız ad + e-poçt + şifrə
  │               → emailVerified = null (admin təsdiqi gözlənilir)
  │
  └── [Digər]  → Qrup seç
                  → emailVerified = NOW() (dərhal giriş)
```

### 5.2 Sual Müəllim Təyin Etmə (v15)

```
Admin → Suallar → Redaktə → "Müəllim" dropdown → Saxla
  → PUT /api/admin/questions/[id]  { teacherId: "..." }

Admin → Suallar → Çoxlu seç → "Müəllimə Təhkim Et" → Müəllim seç → Saxla
  → POST /api/admin/questions/bulk-teacher  { questionIds: [...], teacherId: "..." }

CSV import (teacher sütunu):
  teacher = "ali@test.com"   → DB-dən teacher_id tapılır
  teacher = "user_id_xxx"    → birbaşa ID kimi istifadə
  teacher = ""               → dəyişdirilmir
```

### 5.3 Brute-Force Qorunması (v15)

```
Login cəhdi (lib/auth.ts → authorize())
  ↓
checkLoginRateLimit(email)
  → login_rate_limits.attempts += 1 (15 dəqiqəlik pəncərədə)
  → attempts > 10 → return null (blok)
  ↓
Şifrə düzgündürsə → resetLoginRateLimit(email)
  → login_rate_limits cədvəlindən sətir silinir
```

### 5.4 Soft Delete (Bütün Resurslarda)

```
Resurs silinməsi heç zaman fiziki silmə etmir:
  users.deleted_at = NOW()           (+ deletion_reason məcburi)
  exams.deleted_at = NOW()
  questions.deleted_at = NOW()
  materials.deleted_at = NOW()

Auth.ts: deleted_at != null → girişi bloklayır
API: isNull(table.deletedAt) filtrini bütün GET-lərdə tətbiq edir
```

### 5.5 Müəllim Məlumat İzolyasiyası

```
Teacher actor bütün sorğularda filtrə məruz qalır:
  users:     WHERE teacher_id = session.user.id
  questions: WHERE teacher_id = session.user.id
  exams:     WHERE teacher_id = session.user.id
  materials: WHERE created_by = session.user.id
  results:   JOIN users WHERE users.teacher_id = session.user.id

Ownership check (403 vs 404):
  getQAndCheckOwnership(id, session)
    → q.teacherId !== session.user.id → { forbidden: true }  → 403
    → q bulunamadı                    → { forbidden: false } → 404
```

### 5.6 Bildiriş Sistemi

| Növ | Hədəf | Pusher kanalı |
|---|---|---|
| `all` | Hamıya | `notifications` |
| `group` | Qrupa | `group-{groupId}` |
| `individual` | Fərdi | `private-user-{userId}` |

> Teacher yalnız `individual` tipi göndərə bilir, yalnız öz tələbəsinə.

### 5.7 Real-time Arxitektura

```
Server → pusher.trigger() → Pusher cloud (ap2) → pusher-js → Browser
```

### 5.8 İmtahan Məntiqi

```
/exam GET
  └─ Mövcud in_progress sessiya? → davam et (elapsed_seconds bərpası)
  └─ Aktiv exam (qrupa görə, sonra global)
  └─ Shuffle suallar + seçimlər
  └─ Yeni exam_session yarat

Anti-cheat: window.blur → tabSwitches++ → DB-yə yazılır
```

### 5.9 PDF və Export

| Fayl | URL | Giriş |
|---|---|---|
| Admin nəticə PDF | `GET /api/admin/export/pdf` | reporter+ |
| Excel export | `GET /api/admin/export/results` | reporter+ |
| Şəxsi nəticə PDF | `GET /api/user/result/[id]` | Öz nəticəsi |
| Sertifikat PDF | `GET /api/user/certificate/[id]` | ≥70% |

---

## 6. API Cədvəli (Tam — v15)

### Public
| Method | URL | Açıqlama |
|---|---|---|
| GET | `/api/verify/[id]` | Sertifikat doğrulama |
| GET | `/api/groups` | Qrup siyahısı |
| GET | `/api/teachers` | Müəllim siyahısı (qeydiyyat üçün) |

### Auth tələb edən
| Method | URL | Açıqlama |
|---|---|---|
| POST | `/api/register` | Qeydiyyat (role: student/teacher/other) |
| GET,POST | `/api/messages` | Söhbət |
| GET | `/api/materials` | Aktiv materiallar |
| GET | `/api/notifications` | Bildirişlər |
| PATCH | `/api/notifications` | Oxundu işarələ |
| GET | `/api/advertisements` | Elanlar |
| POST | `/api/pusher/auth` | Pusher kanal auth |
| POST | `/api/user/heartbeat` | last_seen_at yenilə |
| POST | `/api/exam/save` | Cavabları saxla |
| POST | `/api/exam/submit` | İmtahanı bitir |

### Admin API
| Method | URL | İcazə | Qeyd |
|---|---|---|---|
| GET,POST | `/api/admin/users` | admin/teacher | teacher öz tələbəsini yarada bilər |
| PUT,DELETE | `/api/admin/users/[id]` | admin/teacher | ownership check |
| POST | `/api/admin/users/[id]/impersonate` | admin only | |
| GET,POST | `/api/admin/questions` | worker+ | |
| GET,PUT,DELETE | `/api/admin/questions/[id]` | worker+ | PUT: teacherId field (v15) |
| POST | `/api/admin/questions/bulk-exam` | worker+ | |
| POST | `/api/admin/questions/bulk-teacher` | admin only | YENİ (v15) |
| POST | `/api/admin/questions/import` | worker+ | teacher sütunu (v15) |
| GET | `/api/admin/questions/template` | worker+ | teacher sütunu (v15) |
| GET,POST | `/api/admin/exams` | manager+/teacher | |
| GET,PUT,DELETE | `/api/admin/exams/[id]` | manager+/teacher | ownership check |
| GET,POST | `/api/admin/groups` | manager+ | |
| GET | `/api/admin/results` | reporter+ | teacher: öz tələbələri |
| GET | `/api/admin/export/results` | reporter+ | |
| GET | `/api/admin/export/pdf` | reporter+ | |
| GET,POST | `/api/admin/materials` | teacher+ | teacher: öz materialları |
| PUT,DELETE | `/api/admin/materials/[id]` | teacher+ | ownership check |
| GET,POST | `/api/admin/notifications` | teacher+ | teacher: yalnız fərdi |
| GET,POST | `/api/admin/advertisements` | manager+ | |
| PUT,DELETE | `/api/admin/advertisements/[id]` | manager+ | |

---

## 7. Təhlükəsizlik Qeydləri

| Sahə | Metod | Status |
|---|---|---|
| SQL Injection | Drizzle ORM parameterized queries | ✅ Qorunub |
| XSS | React auto-escape, dangerouslySetInnerHTML yoxdur | ✅ Qorunub |
| Sensitive Data | `.env` gitignore-da, `process.env` ilə | ✅ Qorunub |
| Şifrə hashleme | bcryptjs cost=12 | ✅ Qorunub |
| Brute-force | `login_rate_limits` — 10 cəhd/15 dəq | ✅ Qorunub (v15) |
| RBAC | Hər endpointdə rol yoxlaması | ✅ Qorunub |
| Ownership | get*AndCheckOwnership() — 403 vs 404 | ✅ Qorunub |

---

## 8. Mühit Dəyişənləri

```env
# Neon PostgreSQL
DATABASE_URL=postgresql://user:pass@host/db?sslmode=require

# NextAuth
AUTH_SECRET=random-32-char-string
AUTH_URL=http://localhost:3000
NEXTAUTH_URL=https://exam-portal-nine-azure.vercel.app

# Pusher (ap2 cluster)
PUSHER_APP_ID=2149059
PUSHER_KEY=a11d4fbad3508c00e265
PUSHER_SECRET=1bad7423ee063bae67ed
PUSHER_CLUSTER=ap2
NEXT_PUBLIC_PUSHER_KEY=a11d4fbad3508c00e265
NEXT_PUBLIC_PUSHER_CLUSTER=ap2

# Admin seed
ADMIN_EMAIL=siz@example.com
ADMIN_PASSWORD=<ən az 10 simvollu güclü şifrə>
ADMIN_NAME=Admin
```

---

## 9. Deployment (Vercel)

1. GitHub `master` branch-a push → Vercel avtomatik deploy
2. Vercel Dashboard → Settings → Environment Variables-a yuxarıdakıları əlavə et
3. İlk deploy: `instrumentation.ts` → `initDatabase()` — bütün cədvəllər, sütunlar yaranır
4. Mövcud data toxunulmur: `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`

---

## 10. Əsas Qeydlər

- **Mövcud data qorunur:** Bütün migrasiyanlar `IF NOT EXISTS` ilə — heç bir sətir silinmir
- **Soft delete hər yerdə:** `deleted_at` — admin silmə səbəbi məcburi; hard delete yoxdur
- **Teacher izolyasiyası:** Hər resurs endpoint-ində `WHERE teacher_id = session.user.id`
- **Brute-force:** 10 uğursuz cəhd → 15 dəqiqə blok (DB-də izlənilir, Vercel-ə uyğun)
- **Heartbeat:** hər 30s `POST /api/user/heartbeat`
- **Pusher cluster:** ap2 (Asia Pacific)
- **Sertifikat ID:** `exam_attempts.id` (UUID)
