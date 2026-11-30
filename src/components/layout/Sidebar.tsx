'use client'

import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, FileText, Settings, ChevronRight, ChevronLeft, Users2, TrendingUp, CheckSquare, Package, Wallet, UserCog, ShoppingBag, Megaphone, GraduationCap, Inbox, Award, Bot, ScanSearch, BarChart3, Sparkles, FileBox, Calculator, FileCheck2, Receipt, ClipboardList, MessagesSquare, Smartphone, Globe, FileSpreadsheet, Activity, BookOpen, Tag } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCrmAwaiting } from '@/lib/use-crm-awaiting'
import type { User } from '@/types'

const NAV = [
  { href: '/dashboard',       label: 'Dashboard',   icon: LayoutDashboard },
  // Tarefas e Agenda viraram uma página só (a Agenda é uma aba lá dentro).
  { href: '/dashboard/tasks', label: 'Tarefas e Agenda', icon: CheckSquare },
  // 'Projetos' (/design-projects) e 'Contatos do Site' (/site-leads) saíram do menu:
  // as rotas continuam existindo, só não aparecem na navegação.
  { href: '/solicitacoes',    label: 'Solicitações', icon: ClipboardList },
  { href: '/documentos',      label: 'Documentos',   icon: BookOpen },
  { href: '/dashboard/project-reading', label: 'Leitura de Projeto', icon: ScanSearch },
  { href: '/crm',             label: 'CRM WhatsApp', icon: MessagesSquare },
  { href: '/shipping',        label: 'Expedição',   icon: Package },
  { href: '/partners',        label: 'Parceiros',   icon: Users2 },
  { href: '/metropolitano',   label: 'Metropolitano', icon: Award },
  { href: '/treinamento',     label: 'Treinamento', icon: GraduationCap },
  { href: '/politicas',       label: 'Políticas',   icon: FileCheck2 },
]
const ADMIN_NAV = [
  { href: '/reports', label: 'Relatórios', icon: BarChart3 },
  { href: '/black-friday', label: 'Black Oferta', icon: Tag },
  { href: '/marketing', label: 'Marketing', icon: Megaphone },
  { href: '/site-admin', label: 'Site', icon: Globe },
  { href: '/finance', label: 'Financeiro', icon: Wallet },
  { href: '/hr', label: 'RH', icon: UserCog },
  { href: '/purchases', label: 'Notas de Entrada', icon: ShoppingBag },
  { href: '/pricing', label: 'Cotação e Preços', icon: Calculator },
  // só admin: fora do PAGE_CATALOG, então nenhum papel consegue liberar
  { href: '/propostas', label: 'Orçamento de Produtos', icon: FileSpreadsheet },
  { href: '/fiscal', label: 'Fiscal (NF-e/NFC-e)', icon: Receipt },
  { href: '/admin', label: 'Administração', icon: Settings },
  { href: '/admin/atividade', label: 'Atividade da equipe', icon: Activity },
  { href: '/bot-config', label: 'Robô WhatsApp', icon: Bot },
  { href: '/crm-instances', label: 'Números do CRM', icon: Smartphone },
  { href: '/theme-admin', label: 'Tema Viver de IA', icon: Sparkles },
]
const MARKETING_ITEM = { href: '/marketing', label: 'Marketing', icon: Megaphone }

// SVGs extraídos para não repetir código
const LogoFull = () => (
  <svg className="h-12 w-auto" viewBox="0 0 414 125" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 68.6755C11.2997 69.8537 24.2905 72.5912 32.0341 78.8889C39.7078 84.644 45.39 96.3187 49.5285 104.822C52.3395 110.597 54.4382 114.909 55.9652 114.909C57.9937 114.909 58.6553 112.535 59.7228 108.705C61.227 103.308 63.5371 95.0188 71.6124 86.4054C80.2031 77.6924 87.1065 73.7262 88.1803 73.5217C86.8372 69.2116 82.6556 71.0035 82.6556 71.0035C82.6556 71.0035 80.5649 71.6009 78.5156 72.9058C77.2236 73.7286 76.0665 74.4424 74.9828 75.111C69.4595 78.5183 65.84 80.7513 55.9652 90.2408C55.5759 88.5515 55.7459 86.6928 55.9216 84.7711C56.7538 75.669 57.7152 65.1533 0 64.5217V68.6755Z" fill="#0A1F3B"/>
    <path d="M114.612 64.0144C105.246 62.5105 94.8228 59.2944 87.4133 52.6259C80.6543 47.5566 73.9977 37.4861 68.4251 29.0556C63.3737 21.4136 59.213 15.1191 56.6744 15.1191C53.6862 15.1189 52.8484 18.1214 51.5506 22.7728C49.9785 28.4076 47.7312 36.462 40.1681 44.5293C31.5774 53.2427 27.8954 54.9607 26.208 55.7276C26.208 55.7276 33.7149 56.4974 35.7094 55.7276C42.5469 53.0884 47.482 47.3226 51.8885 42.1742C53.0128 40.8607 54.1027 39.5873 55.1809 38.4164L56.6736 42.7781C56.8962 43.7445 57.0412 44.7223 57.1868 45.7045C58.4681 54.3486 59.8004 63.3372 114.612 67.9631V64.0144Z" fill="#CBA455"/>
    <path d="M136.615 96.0738H137.86V115.66H136.615V96.0738ZM137.219 90.9413C136.892 90.9413 136.602 90.8281 136.351 90.6017C136.099 90.3501 135.973 90.0607 135.973 89.7337C135.973 89.3815 136.086 89.0921 136.313 88.8657C136.564 88.6141 136.866 88.4883 137.219 88.4883C137.546 88.4883 137.835 88.6141 138.087 88.8657C138.338 89.0921 138.464 89.3689 138.464 89.6959C138.464 90.023 138.338 90.3123 138.087 90.5639C137.835 90.8155 137.546 90.9413 137.219 90.9413ZM151.064 115.773C149.504 115.773 148.309 115.333 147.479 114.453C146.649 113.547 146.234 112.327 146.234 110.792V87.658H147.479V110.565C147.479 113.308 148.699 114.679 151.14 114.679C151.844 114.679 152.473 114.566 153.027 114.339L153.14 115.396C152.461 115.648 151.769 115.773 151.064 115.773ZM173.935 96.0738V115.66H172.728V110.905C172.124 112.44 171.155 113.635 169.822 114.49C168.488 115.346 166.903 115.773 165.067 115.773C162.526 115.773 160.538 115.069 159.104 113.66C157.67 112.251 156.953 110.226 156.953 107.584V96.0738H158.198V107.509C158.198 109.823 158.79 111.597 159.972 112.83C161.18 114.037 162.891 114.641 165.105 114.641C167.444 114.641 169.294 113.924 170.652 112.49C172.011 111.031 172.69 109.081 172.69 106.641V96.0738H173.935ZM206.693 95.9228C209.083 95.9228 210.958 96.6273 212.316 98.0362C213.7 99.4451 214.392 101.483 214.392 104.15V115.66H213.146V104.225C213.146 101.911 212.58 100.15 211.448 98.9419C210.316 97.7091 208.706 97.0927 206.618 97.0927C204.278 97.0927 202.416 97.8223 201.032 99.2816C199.649 100.741 198.957 102.678 198.957 105.093V115.66H197.711V104.225C197.711 101.911 197.145 100.15 196.013 98.9419C194.881 97.7091 193.283 97.0927 191.22 97.0927C188.855 97.0927 186.981 97.8223 185.597 99.2816C184.239 100.716 183.559 102.653 183.559 105.093V115.66H182.314V96.0738H183.522V100.791C184.125 99.2816 185.094 98.0991 186.427 97.2437C187.786 96.3631 189.409 95.9228 191.296 95.9228C193.183 95.9228 194.768 96.3757 196.051 97.2814C197.334 98.1871 198.189 99.508 198.617 101.244C199.196 99.6086 200.19 98.3129 201.598 97.3569C203.007 96.4008 204.706 95.9228 206.693 95.9228ZM222.559 96.0738H223.804V115.66H222.559V96.0738ZM223.163 90.9413C222.835 90.9413 222.546 90.8281 222.295 90.6017C222.043 90.3501 221.917 90.0607 221.917 89.7337C221.917 89.3815 222.03 89.0921 222.257 88.8657C222.508 88.6141 222.81 88.4883 223.163 88.4883C223.49 88.4883 223.779 88.6141 224.031 88.8657C224.282 89.0921 224.408 89.3689 224.408 89.6959C224.408 90.023 224.282 90.3123 224.031 90.5639C223.779 90.8155 223.49 90.9413 223.163 90.9413ZM241.424 95.9228C243.864 95.9228 245.789 96.6399 247.198 98.0739C248.607 99.4828 249.311 101.508 249.311 104.15V115.66H248.066V104.225C248.066 101.911 247.474 100.15 246.292 98.9419C245.135 97.7091 243.474 97.0927 241.31 97.0927C238.87 97.0927 236.945 97.8223 235.536 99.2816C234.128 100.716 233.423 102.653 233.423 105.093V115.66H232.178V96.0738H233.385V100.867C234.014 99.3319 235.021 98.1242 236.404 97.2437C237.813 96.3631 239.486 95.9228 241.424 95.9228ZM274.517 96.0738V115.66H273.309V110.301C272.579 112.012 271.46 113.358 269.95 114.339C268.466 115.295 266.768 115.773 264.856 115.773C263.069 115.773 261.446 115.358 259.987 114.528C258.528 113.673 257.371 112.49 256.515 110.981C255.685 109.471 255.27 107.76 255.27 105.848C255.27 103.936 255.685 102.225 256.515 100.716C257.371 99.2061 258.528 98.0362 259.987 97.2059C261.446 96.3505 263.069 95.9228 264.856 95.9228C266.742 95.9228 268.428 96.4008 269.913 97.3569C271.422 98.3129 272.542 99.6338 273.271 101.319V96.0738H274.517ZM264.893 114.641C266.478 114.641 267.9 114.276 269.158 113.547C270.441 112.792 271.447 111.748 272.177 110.414C272.906 109.081 273.271 107.559 273.271 105.848C273.271 104.137 272.906 102.628 272.177 101.319C271.447 99.986 270.441 98.9545 269.158 98.2249C267.9 97.4701 266.478 97.0927 264.893 97.0927C263.308 97.0927 261.874 97.4701 260.591 98.2249C259.333 98.9545 258.339 99.986 257.61 101.319C256.88 102.628 256.515 104.137 256.515 105.848C256.515 107.559 256.88 109.081 257.61 110.414C258.339 111.748 259.333 112.792 260.591 113.547C261.874 114.276 263.308 114.641 264.893 114.641ZM290.399 115.773C288.537 115.773 286.864 115.358 285.38 114.528C283.921 113.673 282.763 112.49 281.908 110.981C281.078 109.471 280.662 107.76 280.662 105.848C280.662 103.936 281.078 102.225 281.908 100.716C282.763 99.2061 283.921 98.0362 285.38 97.2059C286.864 96.3505 288.537 95.9228 290.399 95.9228C291.883 95.9228 293.255 96.2122 294.513 96.7908C295.796 97.3443 296.84 98.1746 297.645 99.2816L296.701 100.074C295.997 99.0929 295.091 98.3507 293.984 97.8475C292.902 97.3443 291.707 97.0927 290.399 97.0927C288.789 97.0927 287.33 97.4701 286.021 98.2249C284.738 98.9545 283.732 99.986 283.002 101.319C282.273 102.628 281.908 104.137 281.908 105.848C281.908 107.559 282.273 109.081 283.002 110.414C283.732 111.748 284.738 112.792 286.021 113.547C287.33 114.276 288.789 114.641 290.399 114.641C291.707 114.641 292.902 114.39 293.984 113.886C295.091 113.383 295.997 112.641 296.701 111.66L297.645 112.415C296.84 113.522 295.796 114.364 294.513 114.943C293.255 115.497 291.883 115.773 290.399 115.773ZM289.078 123.774C287.971 123.774 287.015 123.447 286.21 122.793L286.701 122C287.33 122.554 288.122 122.831 289.078 122.831C289.858 122.831 290.487 122.642 290.965 122.264C291.443 121.887 291.682 121.359 291.682 120.679C291.682 120.05 291.443 119.535 290.965 119.132C290.512 118.755 289.883 118.566 289.078 118.566H288.399L289.267 115.471H290.21L289.569 117.736C290.55 117.786 291.317 118.075 291.871 118.604C292.45 119.157 292.739 119.862 292.739 120.717C292.739 121.623 292.387 122.352 291.682 122.906C291.003 123.485 290.135 123.774 289.078 123.774ZM320.253 96.0738V115.66H319.045V110.301C318.315 112.012 317.196 113.358 315.686 114.339C314.202 115.295 312.504 115.773 310.592 115.773C308.805 115.773 307.183 115.358 305.723 114.528C304.264 113.673 303.107 112.49 302.251 110.981C301.421 109.471 301.006 107.76 301.006 105.848C301.006 103.936 301.421 102.225 302.251 100.716C303.107 99.2061 304.264 98.0362 305.723 97.2059C307.183 96.3505 308.805 95.9228 310.592 95.9228C312.479 95.9228 314.164 96.4008 315.649 97.3569C317.158 98.3129 318.278 99.6338 319.007 101.319V96.0738H320.253ZM310.629 114.641C312.214 114.641 313.636 114.276 314.894 113.547C316.177 112.792 317.183 111.748 317.913 110.414C318.643 109.081 319.007 107.559 319.007 105.848C319.007 104.137 318.643 102.628 317.913 101.319C317.183 99.986 316.177 98.9545 314.894 98.2249C313.636 97.4701 312.214 97.0927 310.629 97.0927C309.044 97.0927 307.61 97.4701 306.327 98.2249C305.069 98.9545 304.075 99.986 303.346 101.319C302.616 102.628 302.251 104.137 302.251 105.848C302.251 107.559 302.616 109.081 303.346 110.414C304.075 111.748 305.069 112.792 306.327 113.547C307.61 114.276 309.044 114.641 310.629 114.641ZM313.535 92.3754C313.007 92.3754 312.541 92.2622 312.139 92.0357C311.761 91.7841 311.309 91.4193 310.78 90.9413C310.378 90.5639 310.013 90.2746 309.686 90.0733C309.384 89.8721 309.069 89.7714 308.742 89.7714C308.139 89.7714 307.661 89.9978 307.308 90.4507C306.981 90.8784 306.793 91.4822 306.742 92.2622H305.799C305.849 91.2055 306.126 90.3627 306.629 89.7337C307.157 89.1047 307.849 88.7902 308.705 88.7902C309.233 88.7902 309.686 88.916 310.063 89.1676C310.466 89.394 310.931 89.7463 311.46 90.2243C311.862 90.6017 312.214 90.891 312.516 91.0923C312.843 91.2935 313.17 91.3942 313.497 91.3942C314.101 91.3942 314.567 91.1803 314.894 90.7526C315.246 90.2998 315.447 89.7085 315.498 88.9789H316.441C316.391 89.9853 316.101 90.8029 315.573 91.4319C315.07 92.0609 314.391 92.3754 313.535 92.3754ZM336.022 115.773C334.21 115.773 332.562 115.358 331.078 114.528C329.619 113.673 328.474 112.49 327.644 110.981C326.814 109.471 326.398 107.76 326.398 105.848C326.398 103.936 326.814 102.225 327.644 100.716C328.474 99.2061 329.619 98.0362 331.078 97.2059C332.562 96.3505 334.21 95.9228 336.022 95.9228C337.858 95.9228 339.506 96.3505 340.966 97.2059C342.425 98.0362 343.57 99.2061 344.4 100.716C345.23 102.225 345.645 103.936 345.645 105.848C345.645 107.76 345.23 109.471 344.4 110.981C343.57 112.49 342.425 113.673 340.966 114.528C339.506 115.358 337.858 115.773 336.022 115.773ZM336.022 114.641C337.607 114.641 339.028 114.276 340.286 113.547C341.569 112.792 342.576 111.748 343.305 110.414C344.035 109.081 344.4 107.559 344.4 105.848C344.4 104.137 344.035 102.628 343.305 101.319C342.576 99.986 341.569 98.9545 340.286 98.2249C339.028 97.4701 337.607 97.0927 336.022 97.0927C334.437 97.0927 333.003 97.4701 331.72 98.2249C330.462 98.9545 329.468 99.986 328.738 101.319C328.009 102.628 327.644 104.137 327.644 105.848C327.644 107.559 328.009 109.081 328.738 110.414C329.468 111.748 330.462 112.792 331.72 113.547C333.003 114.276 334.437 114.641 336.022 114.641Z" fill="#0A1F3B"/>
    <path d="M174.603 78.7227H134.957V13.73H146.295V67.6017H174.603V78.7227ZM187.463 29.5449V56.6252C187.463 64.4243 191.434 68.2516 197.789 68.2516C205.011 68.2516 210.499 61.969 210.499 54.0977V29.5449H221.909V78.6504H211.221L210.499 69.2626C207.971 73.8843 202.916 79.0115 193.24 79.0115C182.841 79.0115 176.125 72.44 176.125 61.0302V29.5449H187.463ZM239.137 48.7538L253.435 29.6171H269.683L254.302 50.1981L268.311 78.7227H253.652L245.419 62.0412L239.137 70.4903V78.7227H226.211V13.73H239.137V48.7538ZM307.834 78.7227V54.6754C307.834 45.1431 303.718 40.0159 296.785 40.0159C290.647 40.0159 285.52 45.9375 284.87 53.0867V78.7227H273.532V29.6171H284.148L284.87 39.0772C287.325 34.311 291.947 29.256 300.396 29.256C311.589 29.256 319.171 37.1996 319.171 48.5372V78.7227H307.834ZM322.951 54.1699C322.951 39.2216 332.772 29.256 347.504 29.256C362.235 29.256 372.129 39.2216 372.129 54.1699C372.129 69.1182 362.235 79.0837 347.504 79.0837C332.772 79.0837 322.951 69.1182 322.951 54.1699ZM334.505 54.0977C334.505 62.4023 339.777 67.8906 347.504 67.8906C355.23 67.8906 360.574 62.4023 360.574 54.0977C360.574 45.9375 355.23 40.4492 347.504 40.4492C339.777 40.4492 334.505 45.9375 334.505 54.0977ZM411.479 64.9298C411.479 73.3788 404.33 79.0837 393.353 79.0837C385.482 79.0837 379.055 76.123 374.289 71.429L379.777 62.5467C382.954 65.5797 387.576 68.6127 393.57 68.6127C397.542 68.6127 399.997 66.8796 399.997 64.4243C399.997 56.2641 374.939 61.6801 374.939 44.3488C374.939 35.6109 382.521 29.256 392.559 29.256C400.43 29.256 406.857 32.5779 411.118 37.8495L403.68 44.9987C400.864 41.7491 396.458 40.0881 391.981 40.0881C388.587 40.0881 386.276 41.8935 386.276 44.421C386.276 51.7146 411.479 47.2373 411.479 64.9298Z" fill="#0A1F3B"/>
  </svg>
)

const LogoIcon = () => (
  <svg className="w-9 h-9" viewBox="0 0 34 31" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M0 16.4349C3.35172 16.7964 7.20507 17.6365 9.50197 19.5692C11.7782 21.3354 13.4636 24.9182 14.6912 27.5277C15.525 29.3 16.1475 30.6234 16.6004 30.6234C17.2022 30.6234 17.3984 29.8949 17.715 28.7193C18.1612 27.063 18.8464 24.5193 21.2418 21.8759C23.7899 19.202 25.8377 17.9849 26.1562 17.9221C25.7577 16.5994 24.5174 17.1493 24.5174 17.1493C24.5174 17.1493 23.8972 17.3327 23.2894 17.7331C22.9062 17.9856 22.5629 18.2047 22.2415 18.4098C20.6032 19.4555 19.5295 20.1408 16.6004 23.0529C16.485 22.5345 16.5354 21.9641 16.5875 21.3744C16.8344 18.5811 17.1195 15.3539 0 15.1602V16.4349Z" fill="#0A1F3B"/>
    <path d="M33.9998 15.0053C31.2216 14.5437 28.1299 13.5568 25.9321 11.5103C23.9273 9.9546 21.9528 6.86412 20.2998 4.27693C18.8015 1.93167 17.5673 4.8373e-09 16.8143 4.8373e-09C15.9279 -7.70888e-05 15.6795 0.921353 15.2945 2.34881C14.8282 4.07802 14.1616 6.54979 11.9182 9.02555C9.37007 11.6996 8.27788 12.2268 7.77734 12.4621C7.77734 12.4621 10.0041 12.6984 10.5957 12.4621C12.6238 11.6522 14.0877 9.88276 15.3948 8.30283C15.7282 7.8997 16.0515 7.5089 16.3713 7.14958L16.8141 8.48813C16.8801 8.78473 16.9231 9.08477 16.9663 9.3862C17.3464 12.0389 17.7416 14.7974 33.9998 16.2171V15.0053Z" fill="#CBA455"/>
  </svg>
)

function visibleNavHasCrm(isAdmin: boolean, canAccessNav: (href: string) => boolean) {
  return isAdmin || canAccessNav('/crm')
}

// `focus`: telas que precisam de largura (o CRM) começam com o menu recolhido e guardam a escolha à parte.
export function Sidebar({ user, allowedPages, roleLabel, focus = false }: { user: User | null; allowedPages?: string[] | null; roleLabel?: string; focus?: boolean }) {
  const collapseKey = focus ? 'sidebar-collapsed-focus' : 'sidebar-collapsed'
  const pathname = usePathname()
  const [collapsedState, setCollapsed] = useState(false)
  const [mounted, setMounted] = useState(false)
  // celular: o menu vira uma gaveta (aberta pelo botão ☰ do cabeçalho) e nunca fica "recolhido"
  const [mobileOpen, setMobileOpen] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const collapsed = collapsedState && !isMobile

  // Ao clicar num item que abre submenu (Financeiro/Robô WhatsApp/Admin), os
  // links novos entram DEPOIS do item clicado — se ele já estava perto do
  // fim da área visível do menu, o submenu nasce fora da tela e a gestora
  // precisa rolar por conta própria pra achar. Rola sozinho até o último
  // link do submenu aberto ficar visível.
  //
  // scrollIntoView (com ou sem 'smooth', com ou sem 1x requestAnimationFrame)
  // se mostrou nada confiável nos testes ao vivo — ora deixava ~40px pra
  // fora, ora não rolava nada, provavelmente por causa da transição de rota
  // do App Router (o pathname muda antes do layout do submenu assentar de
  // verdade). Em vez de depender da heurística do navegador, calculamos a
  // conta na mão a partir da geometria real (getBoundingClientRect) e
  // aplicamos direto no scrollTop, dentro de um duplo requestAnimationFrame
  // — padrão pra garantir que já rodou depois do primeiro paint do layout novo.
  const navRef = useRef<HTMLElement>(null)
  const lastSubmenuLinkRef = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    // requestAnimationFrame fica pausado quando a aba não está em primeiro
    // plano (confirmado -- era a causa real de tudo ter falhado ao testar:
    // o rAF nunca chegava a disparar). setTimeout não sofre desse problema.
    function adjust() {
      const nav = navRef.current
      const target = lastSubmenuLinkRef.current
      if (!nav || !target) return
      const navRect = nav.getBoundingClientRect()
      const targetRect = target.getBoundingClientRect()
      const overflowBottom = targetRect.bottom - navRect.bottom
      if (overflowBottom > 0) nav.scrollTop += overflowBottom + 8
      const overflowTop = navRect.top - targetRect.top
      if (overflowTop > 0) nav.scrollTop -= overflowTop + 8
    }
    // Medido ao vivo: às vezes a fonte troca (FOUT->fonte final) ou algo
    // mais reflowa a lista logo depois da primeira medição, deixando uns
    // 30px pra fora de novo. Uma segunda passada 300ms depois corrige isso
    // sem custo perceptível (idempotente: se já estava certo, não faz nada).
    const t1 = setTimeout(adjust, 80)
    const t2 = setTimeout(adjust, 350)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [pathname])

  // Antes o menu inteiro ficava invisível (return null) até ler o localStorage,
  // e como cada seção tem o próprio layout, ele sumia e voltava a cada clique.
  // useLayoutEffect aplica o "recolhido" antes da tela ser pintada, sem esconder nada.
  useLayoutEffect(() => {
    const stored = localStorage.getItem(collapseKey)
    // sem preferência salva, telas estreitas (celular) — e as telas de foco — começam recolhidas
    const saved = stored === null ? focus || window.innerWidth < 768 : stored === 'true'
    setCollapsed(saved)
    setMounted(true)
  }, [])

  useLayoutEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const apply = () => setIsMobile(mq.matches)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])
  useEffect(() => { setMobileOpen(false) }, [pathname])
  useEffect(() => {
    const toggle = () => setMobileOpen((v) => !v)
    window.addEventListener('luknos:toggle-menu', toggle)
    return () => window.removeEventListener('luknos:toggle-menu', toggle)
  }, [])

  function toggleCollapse() {
    const newState = !collapsedState
    setCollapsed(newState)
    localStorage.setItem(collapseKey, String(newState))
  }

  const isAdmin = user?.role === 'admin'
  const isMarketing = user?.role === 'marketing'

  // Botão "Tutorial" (aparece após concluir o onboarding do marketing) — só admin/marketing
  const [tutorialDone, setTutorialDone] = useState(false)
  useEffect(() => {
    const read = () => { try { setTutorialDone(localStorage.getItem('mkt_onboarding_done') === '1') } catch {} }
    read()
    window.addEventListener('mkt-onboarding-done', read)
    return () => window.removeEventListener('mkt-onboarding-done', read)
  }, [])

  const canAccess = (href: string) =>
    isAdmin || (allowedPages ?? []).some(p => href === p || href.startsWith(p + '/'))

  // Tarefas e Agenda são a mesma página agora — quem tinha permissão só da
  // antiga /schedules continua enxergando o item no menu.
  const canAccessNav = (href: string) =>
    canAccess(href) || (href === '/dashboard/tasks' && canAccess('/schedules'))

  // contador de conversas do CRM aguardando resposta (só quem tem o item no menu)
  const crmAwaiting = useCrmAwaiting(visibleNavHasCrm(isAdmin, canAccessNav))

  // Treinamento é aberto a todos os logados (cada um vê só as trilhas atribuídas)
  const visibleNav = isAdmin ? NAV : NAV.filter(item => item.href === '/treinamento' || item.href === '/politicas' || canAccessNav(item.href))
  // o acesso comercial (/pricing-comercial) abre a mesma tela de Cotação e Preços, só que sem as margens
  const visibleAdminNav = isAdmin ? ADMIN_NAV : ADMIN_NAV.filter(item => canAccess(item.href) || (item.href === '/pricing' && canAccess('/pricing-comercial')))
  // Papéis sem nenhuma página de operação liberada (ex: marketing puro) caem no atalho dedicado
  if (!isAdmin && visibleNav.length === 0 && visibleAdminNav.length === 0 && isMarketing) {
    visibleNav.push(MARKETING_ITEM)
  }


  return (
    <>
    {mobileOpen && <div className="fixed inset-0 modal-backdrop z-40 md:hidden" onClick={() => setMobileOpen(false)} aria-hidden />}
    <div className={cn(
      'relative z-30 shrink-0 flex',
      'max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:transition-transform max-md:duration-300 max-md:bg-white',
      mobileOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full',
    )}>
      <aside
        className={`flex flex-col h-full min-h-0 border-r border-surface-border max-md:!w-64 ${mounted ? 'transition-all duration-300' : ''} ${collapsed ? 'w-16' : 'w-56'}`}
        style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,0.96) 0%, rgba(255,255,255,0.84) 10%, rgba(247,248,250,0.58) 100%)',
          backdropFilter: 'blur(20px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(20px) saturate(1.4)',
          boxShadow: 'rgba(255,255,255,0.7) 0 1px 0 0 inset, rgba(10,31,59,0.12) 8px 0 24px -12px',
        }}
      >
        {/* Logo */}
        <div className={`shrink-0 flex items-center ${collapsed ? 'justify-center px-2 pt-6 pb-5' : 'px-5 pt-6 pb-5'}`}>
          {!collapsed ? <LogoFull /> : <LogoIcon />}
        </div>

        {/* Nav */}
        <nav ref={navRef} className={`flex-1 min-h-0 overflow-y-auto space-y-0.5 ${collapsed ? 'p-1' : 'p-3'}`}>
          {visibleNav.map(item => {
            const active = pathname === item.href || (pathname.startsWith(item.href + '/') && item.href !== '/dashboard')
            const isPartners = item.href === '/partners'
            const partnersActive = pathname.startsWith('/partners')
            return (
              <div key={item.href}>
                <Link href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn('flex items-center gap-2.5 rounded-pill text-sm transition-colors',
                    collapsed ? 'justify-center px-3 py-2' : 'px-3 py-2',
                    active ? 'bg-gradient-navy text-white font-medium shadow-[0_8px_20px_-8px_rgba(10,31,59,0.45)]' : 'text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.03)]'
                  )}
                >
                  <span className="relative inline-flex">
                    <item.icon className="w-4 h-4 shrink-0" />
                    {collapsed && item.href === '/crm' && crmAwaiting && crmAwaiting.mine > 0 && (
                      <span className={cn('absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 rounded-full text-white text-[9px] font-bold flex items-center justify-center', crmAwaiting.mine_urgent > 0 ? 'bg-red-500' : 'bg-amber-500')}>
                        {crmAwaiting.mine > 9 ? '9+' : crmAwaiting.mine}
                      </span>
                    )}
                  </span>
                  {!collapsed && (
                    <>
                      {item.label}
                      {item.href === '/crm' && crmAwaiting && crmAwaiting.mine > 0 && (
                        <span
                          title={`${crmAwaiting.mine} conversa(s) sua(s) aguardando resposta${crmAwaiting.mine_urgent ? ` — ${crmAwaiting.mine_urgent} urgente(s), há mais de 3 h` : ''}`}
                          className={cn('ml-auto min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold flex items-center justify-center text-white', crmAwaiting.mine_urgent > 0 ? 'bg-red-500' : 'bg-amber-500')}
                        >
                          {crmAwaiting.mine > 99 ? '99+' : crmAwaiting.mine}
                        </span>
                      )}
                      {active && !(item.href === '/crm' && crmAwaiting && crmAwaiting.mine > 0) && <ChevronRight className="w-3 h-3 ml-auto opacity-50" />}
                    </>
                  )}
                </Link>
                {/* Sub-menu Comissões (admin only, parceiros expandido) */}
                {isPartners && isAdmin && !collapsed && partnersActive && (
                  <Link
                    href="/partners/commissions"
                    className={cn(
                      'flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                      pathname.startsWith('/partners/commissions')
                        ? 'text-navy font-medium'
                        : 'text-navy-muted hover:text-navy'
                    )}
                  >
                    Comissões
                  </Link>
                )}
              </div>
            )
          })}

          {visibleAdminNav.length > 0 && (
            <>
              {!collapsed && (
                <div className="pt-4 pb-1 px-3">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-navy-muted/70">Admin</p>
                </div>
              )}
              {visibleAdminNav.map(item => {
                const isFinance = item.href === '/finance'
                const financeOpen = pathname.startsWith('/finance')
                const isBot = item.href === '/bot-config'
                const botOpen = pathname.startsWith('/bot-')
                const isAdminSection = item.href === '/admin'
                const adminOpen = pathname.startsWith('/admin')
                const active = pathname === item.href
                  || (isFinance ? pathname === '/finance' : false)
                  || (isBot ? pathname.startsWith('/bot-') : false)
                  || (isAdminSection ? pathname === '/admin' : false)
                  || (!isFinance && !isBot && !isAdminSection && pathname.startsWith(item.href))
                return (
                  <div key={item.href}>
                    <Link href={item.href}
                      title={collapsed ? item.label : undefined}
                      className={cn('flex items-center gap-2.5 rounded-lg text-sm transition-colors',
                        collapsed ? 'justify-center px-3 py-2' : 'px-3 py-2',
                        active ? 'bg-gradient-navy text-white font-medium shadow-[0_8px_20px_-8px_rgba(10,31,59,0.45)]' : 'text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.03)]'
                      )}
                    >
                      <item.icon className="w-4 h-4 shrink-0" />
                      {!collapsed && <span className="flex-1">{item.label}</span>}
                      {isFinance && !collapsed && financeOpen && <ChevronRight className="w-3 h-3 opacity-40" />}
                      {isBot && !collapsed && botOpen && <ChevronRight className="w-3 h-3 opacity-40" />}
                      {isAdminSection && !collapsed && adminOpen && <ChevronRight className="w-3 h-3 opacity-40" />}
                    </Link>
                    {isAdminSection && !collapsed && adminOpen && (
                      <Link href="/admin/users" ref={lastSubmenuLinkRef}
                        className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                          pathname.startsWith('/admin/users') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                        )}>
                        Usuários e Papéis
                      </Link>
                    )}
                    {isBot && !collapsed && botOpen && (
                      <>
                        <Link href="/bot-config"
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname === '/bot-config' ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Configuração
                        </Link>
                        <Link href="/bot-collaborators"
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname.startsWith('/bot-collaborators') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Colaboradores
                        </Link>
                        <Link href="/bot-conversations"
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname.startsWith('/bot-conversations') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Conversas
                        </Link>
                        <Link href="/bot-dashboard"
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname.startsWith('/bot-dashboard') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Painel
                        </Link>
                        <Link href="/bot-notifications" ref={lastSubmenuLinkRef}
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname.startsWith('/bot-notifications') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Notificações
                        </Link>
                      </>
                    )}
                    {isFinance && !collapsed && financeOpen && (
                      <>
                        <Link href="/finance/suppliers"
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname.startsWith('/finance/suppliers') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Fornecedores
                        </Link>
                        <Link href="/finance/categories" ref={lastSubmenuLinkRef}
                          className={cn('flex items-center gap-2 ml-6 pl-3 pr-3 py-1.5 rounded-lg text-xs transition-colors border-l border-surface-border',
                            pathname.startsWith('/finance/categories') ? 'text-navy font-medium' : 'text-navy-muted hover:text-navy'
                          )}>
                          Categorias
                        </Link>
                      </>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </nav>

        {/* Tutorial (marketing) — acima das notificações, após concluir o onboarding */}
        {(isAdmin || isMarketing) && tutorialDone && (
          <div className={cn('shrink-0', collapsed ? 'px-1 pb-1' : 'px-3 pb-1')}>
            <Link href="/marketing?tour=1" title={collapsed ? 'Tutorial' : undefined}
              className={cn('flex items-center rounded-xl text-navy-muted hover:text-navy hover:bg-[rgba(10,31,59,0.03)] transition-colors',
                collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2')}>
              <GraduationCap className="w-5 h-5 shrink-0" />
              {!collapsed && <span className="text-sm font-medium">Tutorial</span>}
            </Link>
          </div>
        )}

        {/* Rodapé de marca (usuário/notificações/sair viraram o AppHeader, igual ao Viver de IA) */}
        {!collapsed && (
          <div className="shrink-0 py-4 text-center">
            <p className="text-[10px] font-mono uppercase tracking-widest text-navy-muted/50">Luknos</p>
          </div>
        )}
      </aside>

      {/* Botão flutuante de toggle — flutua na borda direita do aside */}
      <button
        onClick={toggleCollapse}
        title={collapsed ? 'Expandir menu' : 'Recolher menu'}
        className="max-md:hidden absolute top-[13px] -right-3.5 z-40 w-8 h-8 rounded-full flex items-center justify-center shadow-lg transition-all hover:scale-110"
        style={{ backgroundColor: 'var(--color-accent-gold)' }}
      >
        <ChevronLeft
          className="w-4 h-4 text-white transition-transform duration-300"
          style={{ transform: collapsed ? 'rotate(180deg)' : 'rotate(0deg)' }}
        />
      </button>
    </div>
    </>
  )
}
