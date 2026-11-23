import { hashPassword } from '../src/services/cryptoHash.js';

// One PHC Medical Officer and one ANM for every facility in the Patient Intake routing list.
const PHC_DIRECTORY = [
  ['Ananthagiri', 'Ananthagiri'], ['Ananthagiri', 'Bheemavaram'], ['Ananthagiri', 'Lungaparthi'], ['Ananthagiri', 'Pinakota'],
  ['Araku Valley', 'Gannela'], ['Araku Valley', 'Madagada'], ['Araku Valley', 'Sunkarametta'],
  ['Chintapalli', 'Korukonda'], ['Chintapalli', 'Lambasingi'], ['Chintapalli', 'Lothugedda'], ['Chintapalli', 'Tajangi'],
  ['Dumbriguda', 'Dumbriguda'], ['Dumbriguda', 'Killoguda'], ['G. Madugula', 'Gemmili'], ['G. Madugula', 'G. Madugula'],
  ['Hukumpeta', 'Hukumpeta'], ['Hukumpeta', 'Uppa'], ['Koyyuru', 'Downooru'], ['Koyyuru', 'Kantaram'], ['Koyyuru', 'Rajendrapalem'], ['Koyyuru', 'U. Cheedipalem'],
  ['Munchingiputtu', 'Kilagada'], ['Munchingiputtu', 'Labburu'], ['Paderu', 'Edulapalem'], ['Paderu', 'Minumuluru'],
  ['Pedabayalu', 'Gomangi'], ['Pedabayalu', 'Pedabayalu'], ['Pedabayalu', 'Rudakota'],
  ['G.K. Veedhi', 'Darakonda'], ['G.K. Veedhi', 'Gudem Kotha Veedhi'], ['G.K. Veedhi', 'Jerrila'], ['G.K. Veedhi', 'Pedavalasa'], ['G.K. Veedhi', 'Raghavendra Nagar'], ['G.K. Veedhi', 'Sapparla'], ['G.K. Veedhi', 'Sileru'],
];

const slugify = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/^$|^\d/g, 'phc');

export const PHC_ANM_LOGIN_DIRECTORY = PHC_DIRECTORY.map(([mandal, facility], index) => {
  const number = String(index + 1).padStart(2, '0');
  const slug = slugify(facility);
  return {
    mandal,
    facility: `${facility} Primary Health Centre`,
    phcUsername: `phc.mo.${slug}.doctor`,
    anmUsername: `anm.${slug}.worker`,
    phcPassword: 'Phc@2026!',
    anmPassword: 'Anm@2026!',
    number,
  };
});

export function getPhcAnmDemoEmployees() {
  return PHC_ANM_LOGIN_DIRECTORY.flatMap((entry) => [
    {
      id: `EMP-PHC-DEMO-${entry.number}`,
      designation: 'phc_officer',
      role: 'PHC Medical Officer',
      specialty: null,
      name: `Dr. ${entry.facility.replace(' Primary Health Centre', '')} Medical Officer`,
      username: entry.phcUsername,
      passwordHash: hashPassword(entry.phcPassword, `phc_demo_${entry.number}_salt`),
      mustChangePassword: false,
      mandal: entry.mandal,
      facility: entry.facility,
      regId: `APMC-DEMO-${entry.number}`,
      phone: `+91 89000${entry.number}01`,
      email: `${entry.phcUsername.replace(/\./g, '.')}@aarogyadrishti.demo`,
      status: 'Active',
      avatar: '',
      createdAt: '2026-11-23T00:00:00.000Z',
      lastLogin: 'Never',
    },
    {
      id: `EMP-ANM-DEMO-${entry.number}`,
      designation: 'anm',
      role: 'Village Health Worker (ANM / ASHA)',
      specialty: null,
      name: `ANM ${entry.facility.replace(' Primary Health Centre', '')}`,
      username: entry.anmUsername,
      passwordHash: hashPassword(entry.anmPassword, `anm_demo_${entry.number}_salt`),
      mustChangePassword: false,
      mandal: entry.mandal,
      facility: `${entry.facility.replace(' Primary Health Centre', '')} Sub-Centre`,
      regId: `AP-GNM-DEMO-${entry.number}`,
      phone: `+91 89100${entry.number}02`,
      email: `${entry.anmUsername.replace(/\./g, '.')}@aarogyadrishti.demo`,
      status: 'Active',
      avatar: '',
      createdAt: '2026-11-23T00:00:00.000Z',
      lastLogin: 'Never',
    },
  ]);
}
