import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { FaChessPawn } from 'react-icons/fa6';
import { RiQrCodeLine, RiRobot2Fill, RiSmartphoneLine, RiSwordFill } from 'react-icons/ri';
import { useSettings } from '../context/SettingsContext';

export const AboutPage: React.FC = () => {
  const { t, lang, canInstallPwa, promptInstallPwa } = useSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const features =
    lang === 'uz'
      ? [
          {
            icon: RiSwordFill,
            title: 'Jonli Onlayn Shaxmat',
            body: 'Tezkor raqib topish, reytingli o‘yinlar, jonli tomosha va aloqa uzilganda o‘yinni davom ettirish imkoniyati.',
          },
          {
            icon: RiRobot2Fill,
            title: 'Oflayn Shaxmat Dvigateli',
            body: 'Internetsiz ham 5 darajali botga qarshi o‘ynang. Internet qaytganida barcha natijalar hisobingizga saqlanadi.',
          },
          {
            icon: RiQrCodeLine,
            title: 'Yonma-yon Do‘stlar Bilan O‘yin',
            body: 'QR-kod yoki Bluetooth orqali yoningizdagi do‘stingiz bilan internetsiz to‘g‘ridan-to‘g‘ri o‘ynang.',
          },
          {
            icon: RiSmartphoneLine,
            title: 'Mobil Ilova Qulayligi',
            body: 'Bosh ekranga o‘rnating: yorug‘ va tungi mavzular, 5 xil shaxmat donalari va chiroyli profil bezaklari.',
          },
        ]
      : lang === 'ru'
      ? [
          {
            icon: RiSwordFill,
            title: 'Онлайн-шахматы в реальном времени',
            body: 'Мгновенный поиск соперников, рейтинговые партии, трансляции и защита при кратковременном обрыве связи.',
          },
          {
            icon: RiRobot2Fill,
            title: 'Игра против бота офлайн',
            body: '5 уровней сложности работают без интернета, а сыгранные партии автоматически синхронизируются с профилем.',
          },
          {
            icon: RiQrCodeLine,
            title: 'Игра вдвоём рядом',
            body: 'Подключайтесь к другу поблизости через QR-код, Bluetooth или режим игры на одном экране.',
          },
          {
            icon: RiSmartphoneLine,
            title: 'Удобство на любом устройстве',
            body: 'Установка на главный экран, светлая и тёмная темы, 5 наборов фигур и наградные рамки профиля.',
          },
        ]
      : [
          {
            icon: RiSwordFill,
            title: 'Real-Time Online Chess',
            body: 'Instant matchmaking across Bullet, Blitz, and Rapid, live spectating, and seamless reconnect protection.',
          },
          {
            icon: RiRobot2Fill,
            title: 'Offline AI & Auto-Sync',
            body: 'Play 5 bot difficulty tiers anywhere without internet. Offline games automatically sync to your profile online.',
          },
          {
            icon: RiQrCodeLine,
            title: 'Nearby P2P & Bluetooth',
            body: 'Play a friend nearby over QR Wi-Fi Direct, Bluetooth, or Pass & Play on a single phone.',
          },
          {
            icon: RiSmartphoneLine,
            title: 'Polished Chess Experience',
            body: 'Installable app, Light & Dark modes, 5 chess piece sets, wooden acoustic sounds, and player portfolios.',
          },
        ];

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="rounded-xl apk-surface p-6 text-center space-y-3">
        <div className="h-12 w-12 mx-auto rounded-lg bg-[#81B64C] border-b-[3px] border-[#45753C] flex items-center justify-center">
          <FaChessPawn className="h-6 w-6 text-white" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black txt-primary">{t.appName}</h1>
        <p className="text-sm txt-muted">{t.tagline}</p>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => navigate('/play/new', { state: { backgroundLocation: location } })}
            className="btn-chess-primary rounded-lg px-5 py-2.5 text-xs font-extrabold"
          >
            {t.home.playOnline}
          </button>
          {canInstallPwa && (
            <button
              type="button"
              onClick={promptInstallPwa}
              className="btn-chess-secondary rounded-lg px-5 py-2.5 text-xs font-bold"
            >
              {t.status.installApp}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {features.map((f) => {
          const Icon = f.icon;
          return (
            <div key={f.title} className="rounded-xl apk-surface p-5 space-y-2">
              <Icon className="h-6 w-6 text-[#81B64C]" />
              <h2 className="font-bold text-base txt-primary">{f.title}</h2>
              <p className="text-xs txt-muted leading-relaxed">{f.body}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
