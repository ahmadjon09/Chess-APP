import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RiArrowLeftLine, RiShieldCheckLine, RiLock2Line } from 'react-icons/ri';
import { useSettings } from '../context/SettingsContext';

type Doc = 'terms' | 'privacy';

const CONTENT: Record<Doc, Record<'uz' | 'ru' | 'en', { intro: string; sections: Array<{ h: string; p: string }> }>> = {
  terms: {
    uz: {
      intro: 'FARZIN shaxmat platformasidan foydalanish shartlari.',
      sections: [
        { h: '1. Xizmatdan foydalanish', p: 'Platforma ro‘yxatdan o‘tgan foydalanuvchilar uchun onlayn shaxmat o‘yinlari, oflayn botlar, do‘stlar bilan suhbat va do‘kon xizmatlarini taqdim etadi. Hisob yaratishda to‘g‘ri ma’lumot ko‘rsatish majburiyatini o‘z zimmangizga olasiz.' },
        { h: '2. Xulq-atvor qoidalari', p: 'Tahqirlash, chiqinish (cheating), spam, botlar orqali reyting sun’iy oshirish va boshqa foydalanuvchilarga zarar yetkazish taqiqlanadi. Bunday harakatlar hisobni bloklashga olib kelishi mumkin.' },
        { h: '3. Tanga va virtual buyumlar', p: 'Tangalar va do‘kon buyumlari virtual hisoblanadi, real pulga ayirib bo‘lmaydi va hisob yopilganda yo‘qoladi.' },
        { h: '4. Mas’uliyat cheklovi', p: 'Xizmat “qaerda bo‘lsa ham” taqdim etiladi. Texnik nosozliklar yoki uzilishlar uchun javobgarlik yuklanmaydi.' },
        { h: '5. O‘zgartirishlar', p: 'Shartlar vaqt o‘tishi bilan yangilanishi mumkin. Platformani davom ettirish yangi shartlarga rozilik bildiradi.' },
      ],
    },
    ru: {
      intro: 'Условия использования шахматной платформы FARZIN.',
      sections: [
        { h: '1. Использование сервиса', p: 'Платформа предоставляет зарегистрированным пользователям онлайн-шахматы, офлайн-ботов, чат с друзьями и магазин. При создании аккаунта вы обязаны указывать достоверные данные.' },
        { h: '2. Правила поведения', p: 'Оскорбления, читерство, спам, накрутка рейтинга ботами и вред другим пользователям запрещены. Такие действия могут привести к блокировке аккаунта.' },
        { h: '3. Монеты и виртуальные предметы', p: 'Монеты и предметы магазина являются виртуальными, не обмениваются на реальные деньги и сгорают при закрытии аккаунта.' },
        { h: '4. Ограничение ответственности', p: 'Сервис предоставляется «как есть». Мы не несём ответственности за технические сбои и перерывы в работе.' },
        { h: '5. Изменения', p: 'Условия могут обновляться. Продолжение использования платформы означает согласие с новой редакцией.' },
      ],
    },
    en: {
      intro: 'Terms of service for the FARZIN chess platform.',
      sections: [
        { h: '1. Using the service', p: 'The platform provides registered users with online chess, offline bots, friend chat and a shop. You must provide accurate information when creating an account.' },
        { h: '2. Conduct rules', p: 'Harassment, cheating, spam, rating manipulation via bots and harming other users are prohibited and may lead to an account ban.' },
        { h: '3. Coins and virtual items', p: 'Coins and shop items are virtual, cannot be exchanged for real money and are lost when the account is closed.' },
        { h: '4. Limitation of liability', p: 'The service is provided “as is”. We are not liable for technical failures or interruptions.' },
        { h: '5. Changes', p: 'Terms may be updated over time. Continuing to use the platform constitutes acceptance of the new version.' },
      ],
    },
  },
  privacy: {
    uz: {
      intro: 'Ma’lumotlaringizni qanday yig‘ish va himoya qilishimiz haqida.',
      sections: [
        { h: '1. Yig‘iladigan ma’lumotlar', p: 'Email, foydalanuvchi nomi, parol (xeshlangan holda), profil ma’lumotlari, o‘yinlar tarixi va do‘kon xaridlari saqlanadi.' },
        { h: '2. Ma’lumotlardan foydalanish', p: 'Ma’lumotlar xizmatni ko‘rsatish, reyting hisoblash, xavfsizlikni ta’minlash va statistika uchun ishlatiladi.' },
        { h: '3. Uchinchi shaxslar', p: 'Ma’lumotlaringiz uchinchi shaxslarga sotilmaydi. Google OAuth orqali kirishda Google siyosati amal qiladi.' },
        { h: '4. Xavfsizlik', p: 'Parollar bcrypt bilan xeshlanadi, JWT tokenlar qisqa muddatli va aylantiriladi (rotation).' },
        { h: '5. O‘chirish huquqi', p: 'Hisobingizni admin orqali o‘chirish so‘rovini yuborishingiz mumkin; barcha shaxsiy ma’lumotlar o‘chiriladi.' },
      ],
    },
    ru: {
      intro: 'Как мы собираем и защищаем ваши данные.',
      sections: [
        { h: '1. Собираемые данные', p: 'Сохраняются email, имя пользователя, пароль (в виде хэша), данные профиля, история партий и покупки в магазине.' },
        { h: '2. Использование данных', p: 'Данные используются для предоставления сервиса, расчёта рейтинга, обеспечения безопасности и статистики.' },
        { h: '3. Третьи лица', p: 'Данные не продаются третьим лицам. При входе через Google OAuth действует политика Google.' },
        { h: '4. Безопасность', p: 'Пароли хэшируются bcrypt, JWT-токены короткочастотны и ротируются.' },
        { h: '5. Право на удаление', p: 'Вы можете запросить удаление аккаунта через администратора; все личные данные будут удалены.' },
      ],
    },
    en: {
      intro: 'How we collect and protect your data.',
      sections: [
        { h: '1. Data we collect', p: 'We store email, username, password (hashed), profile details, game history and shop purchases.' },
        { h: '2. How data is used', p: 'Data is used to provide the service, compute ratings, ensure security and produce statistics.' },
        { h: '3. Third parties', p: 'Data is never sold to third parties. Google OAuth sign-in is governed by Google’s policy.' },
        { h: '4. Security', p: 'Passwords are bcrypt-hashed; JWT tokens are short-lived and rotated.' },
        { h: '5. Deletion rights', p: 'You may request account deletion through an administrator; all personal data will be removed.' },
      ],
    },
  },
};

/** Compact legal document page (terms / privacy) linked from the footer. */
export const LegalPage: React.FC<{ doc: Doc }> = ({ doc }) => {
  const { t, lang } = useSettings();
  const navigate = useNavigate();
  const data = CONTENT[doc][lang];
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 pb-10">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => navigate(-1)} className="btn-chess-secondary rounded-lg p-2" aria-label={t.legal.back}>
          <RiArrowLeftLine className="h-5 w-5" />
        </button>
        <h1 className="flex items-center gap-2 text-xl font-black txt-primary">
          {doc === 'terms' ? <RiShieldCheckLine className="text-[#81B64C]" /> : <RiLock2Line className="text-[#81B64C]" />}
          {doc === 'terms' ? t.legal.termsTitle : t.legal.privacyTitle}
        </h1>
      </div>

      <div className="rounded-xl apk-surface divide-y divide-[var(--border-hairline)] overflow-hidden">
        <p className="p-4 text-sm txt-secondary">{data.intro}</p>
        {data.sections.map((s) => (
          <details key={s.h} className="group">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-bold txt-primary hover:bg-[var(--bg-hover)]/50 transition flex items-center justify-between gap-2">
              {s.h}
              <span className="text-xs txt-muted transition group-open:rotate-90">›</span>
            </summary>
            <p className="px-4 pb-4 text-xs leading-relaxed txt-muted">{s.p}</p>
          </details>
        ))}
      </div>

      <p className="text-center text-[11px] txt-muted">
        {t.legal.updated}: 2026-01-01 · <Link to="/about" className="text-[#81B64C] font-bold">{t.legal.about}</Link>
      </p>
    </div>
  );
};

export default LegalPage;
