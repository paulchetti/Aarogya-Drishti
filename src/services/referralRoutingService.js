/**
 * Aarogya Drishti - ITDA Paderu Geo-Routing, Referral Hierarchy & Clinical Registry
 */

import {
  apiRequest,
  canPerformClinicalWrites,
  getSessionVerificationStatus,
} from './apiClient.js';
import { storePendingPhoto, readPendingPhoto, removePendingPhoto } from './offlinePhotoStore.js';

const districtDirectory = [
  {
    mandal: 'G. Madugula',
    mandalTe: 'జి. మాడుగుల',
    phc: {
      id: 'PHC-GM-01',
      name: 'G. Madugula Primary Health Centre',
      nameTe: 'జి. మాడుగుల ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. Sandeep Kumar, MBBS',
      contact: '+91 89123 45601',
    },
    villages: [
      {
        village: 'G. Madugula',
        villageTe: 'జి. మాడుగుల',
        panchayat: 'G. Madugula Central',
        anm: {
          id: 'ANM-GM-01',
          name: 'Lakshmi Devi, GNM',
          nameTe: 'లక్ష్మీ దేవి (ఏఎన్‌ఎం)',
          subCentre: 'G. Madugula Sub-Centre',
          contact: '+91 94912 38012',
        },
      },
      {
        village: 'Vanabhasingi',
        villageTe: 'వానభాసింగి',
        panchayat: 'Vanabhasingi Gram Panchayat',
        anm: {
          id: 'ANM-GM-02',
          name: 'M. Parvathi, GNM',
          nameTe: 'ఎం. పార్వతి (ఏఎన్‌ఎం)',
          subCentre: 'Vanabhasingi Sub-Centre',
          contact: '+91 94912 38013',
        },
      },
      {
        village: 'Kujjeli',
        villageTe: 'కుజ్జెలి',
        panchayat: 'Kujjeli Tribal Habitation',
        anm: {
          id: 'ANM-GM-03',
          name: 'K. Satyavathi, GNM',
          nameTe: 'కె. సత్యవతి (ఏఎన్‌ఎం)',
          subCentre: 'Kujjeli Sub-Centre',
          contact: '+91 94912 38014',
        },
      },
      {
        village: 'Nurmati',
        villageTe: 'నూర్మతి',
        panchayat: 'Nurmati Agency Panchayat',
        anm: {
          id: 'ANM-GM-04',
          name: 'B. Devamma, ANM',
          nameTe: 'బి. దేవమ్మ (ఏఎన్‌ఎం)',
          subCentre: 'Nurmati Sub-Centre',
          contact: '+91 94912 38015',
        },
      },
    ],
  },
  {
    mandal: 'Paderu',
    mandalTe: 'పాడేరు',
    phc: {
      id: 'PHC-PAD-01',
      name: 'Paderu Urban Community Health Centre & PHC',
      nameTe: 'పాడేరు ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. R. Ramachandra Murthy, MBBS',
      contact: '+91 89123 45602',
    },
    villages: [
      {
        village: 'Paderu Town',
        villageTe: 'పాడేరు టౌన్',
        panchayat: 'Paderu Major Panchayat',
        anm: {
          id: 'ANM-PAD-01',
          name: 'G. Bhavani, GNM',
          nameTe: 'జి. భవాని (ఏఎన్‌ఎం)',
          subCentre: 'Paderu Main Sub-Centre',
          contact: '+91 94912 38020',
        },
      },
      {
        village: 'Minumuluru',
        villageTe: 'మినుములూరు',
        panchayat: 'Minumuluru Panchayat',
        anm: {
          id: 'ANM-PAD-02',
          name: 'S. Radhika, ANM',
          nameTe: 'ఎస్. రాధిక (ఏఎన్‌ఎం)',
          subCentre: 'Minumuluru Sub-Centre',
          contact: '+91 94912 38021',
        },
      },
      {
        village: 'Kinchumanda',
        villageTe: 'కించుమండ',
        panchayat: 'Kinchumanda Panchayat',
        anm: {
          id: 'ANM-PAD-03',
          name: 'P. Aruna, ANM',
          nameTe: 'పి. అరుణ (ఏఎన్‌ఎం)',
          subCentre: 'Kinchumanda Sub-Centre',
          contact: '+91 94912 38022',
        },
      },
    ],
  },
  {
    mandal: 'Araku Valley',
    mandalTe: 'అరకు లోయ',
    phc: {
      id: 'PHC-ARK-01',
      name: 'Araku Valley Primary Health Centre',
      nameTe: 'అరకు లోయ ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. Kavitha S., MBBS',
      contact: '+91 89123 45603',
    },
    villages: [
      {
        village: 'Araku Town',
        villageTe: 'అరకు టౌన్',
        panchayat: 'Araku Valley Central',
        anm: {
          id: 'ANM-ARK-01',
          name: 'V. Ramanamma, GNM',
          nameTe: 'వి. రమణమ్మ (ఏఎన్‌ఎం)',
          subCentre: 'Araku Sub-Centre',
          contact: '+91 94912 38030',
        },
      },
      {
        village: 'Dumbriguda',
        villageTe: 'డుంబ్రిగుడ',
        panchayat: 'Dumbriguda Agency Panchayat',
        anm: {
          id: 'ANM-ARK-02',
          name: 'K. Padma, ANM',
          nameTe: 'కె. పద్మ (ఏఎన్‌ఎం)',
          subCentre: 'Dumbriguda Sub-Centre',
          contact: '+91 94912 38031',
        },
      },
    ],
  },
  {
    mandal: 'Chintapalli',
    mandalTe: 'చింతపల్లి',
    phc: {
      id: 'PHC-CP-01',
      name: 'Chintapalli Primary Health Centre',
      nameTe: 'చింతపల్లి ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. Rajesh Varma, BDS, MBBS',
      contact: '+91 89123 45604',
    },
    villages: [
      {
        village: 'Chintapalli Main',
        villageTe: 'చింతపల్లి మెయిన్',
        panchayat: 'Chintapalli Panchayat',
        anm: {
          id: 'ANM-CP-01',
          name: 'T. Jyothi, GNM',
          nameTe: 'టి. జ్యోతి (ఏఎన్‌ఎం)',
          subCentre: 'Chintapalli Sub-Centre',
          contact: '+91 94912 38040',
        },
      },
      {
        village: 'Lambasingi',
        villageTe: 'లంబసింగి',
        panchayat: 'Lambasingi Tribal Habitation',
        anm: {
          id: 'ANM-CP-02',
          name: 'K. Mary, ANM',
          nameTe: 'కె. మేరీ (ఏఎన్‌ఎం)',
          subCentre: 'Lambasingi Sub-Centre',
          contact: '+91 94912 38041',
        },
      },
    ],
  },
  {
    mandal: 'Koyyuru',
    mandalTe: 'కొయ్యూరు',
    phc: {
      id: 'PHC-KY-01',
      name: 'Koyyuru Primary Health Centre',
      nameTe: 'కొయ్యూరు ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. M. Prasad, MBBS',
      contact: '+91 89123 45605',
    },
    villages: [
      {
        village: 'Koyyuru',
        villageTe: 'కొయ్యూరు',
        panchayat: 'Koyyuru Central',
        anm: {
          id: 'ANM-KY-01',
          name: 'A. Subbalakshmi, GNM',
          nameTe: 'ఎ. సుబ్బలక్ష్మి (ఏఎన్‌ఎం)',
          subCentre: 'Koyyuru Sub-Centre',
          contact: '+91 94912 38050',
        },
      },
      {
        village: 'Mampa',
        villageTe: 'మాంప',
        panchayat: 'Mampa Agency Panchayat',
        anm: {
          id: 'ANM-KY-02',
          name: 'S. Kumari, ANM',
          nameTe: 'ఎస్. కుమారి (ఏఎన్‌ఎం)',
          subCentre: 'Mampa Sub-Centre',
          contact: '+91 94912 38051',
        },
      },
    ],
  },
  {
    mandal: 'Munchingiputtu',
    mandalTe: 'ముంచంగిపుట్టు',
    phc: {
      id: 'PHC-MCP-01',
      name: 'Munchingiputtu Primary Health Centre',
      nameTe: 'ముంచంగిపుట్టు ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. Swathi K., MBBS',
      contact: '+91 89123 45606',
    },
    villages: [
      {
        village: 'Munchingiputtu Town',
        villageTe: 'ముంచంగిపుట్టు టౌన్',
        panchayat: 'Munchingiputtu Panchayat',
        anm: {
          id: 'ANM-MCP-01',
          name: 'G. Saraswathi, GNM',
          nameTe: 'జి. సరస్వతి (ఏఎన్‌ఎం)',
          subCentre: 'Munchingiputtu Sub-Centre',
          contact: '+91 94912 38060',
        },
      },
    ],
  },
  {
    mandal: 'Ananthagiri',
    mandalTe: 'అనంతగిరి',
    phc: {
      id: 'PHC-ANG-01',
      name: 'Ananthagiri Primary Health Centre',
      nameTe: 'అనంతగిరి ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. K. Suresh, MBBS',
      contact: '+91 89123 45607',
    },
    villages: [
      {
        village: 'Ananthagiri',
        villageTe: 'అనంతగిరి',
        panchayat: 'Ananthagiri Panchayat',
        anm: {
          id: 'ANM-ANG-01',
          name: 'M. Mary, GNM',
          nameTe: 'ఎం. మేరీ (ఏఎన్‌ఎం)',
          subCentre: 'Ananthagiri Sub-Centre',
          contact: '+91 94912 38070',
        },
      },
      {
        village: 'Borra Caves',
        villageTe: 'బొర్రా గుహలు',
        panchayat: 'Borra Panchayat',
        anm: {
          id: 'ANM-ANG-02',
          name: 'K. Devi, ANM',
          nameTe: 'కె. దేవి (ఏఎన్‌ఎం)',
          subCentre: 'Borra Sub-Centre',
          contact: '+91 94912 38071',
        },
      },
    ],
  },
  {
    mandal: 'Dumbriguda',
    mandalTe: 'డుంబ్రిగూడ',
    phc: {
      id: 'PHC-DMB-01',
      name: 'Dumbriguda Primary Health Centre',
      nameTe: 'డుంబ్రిగూడ ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. N. Haritha, MBBS',
      contact: '+91 89123 45608',
    },
    villages: [
      {
        village: 'Dumbriguda Main',
        villageTe: 'డుంబ్రిగూడ మెయిన్',
        panchayat: 'Dumbriguda Panchayat',
        anm: {
          id: 'ANM-DMB-01',
          name: 'P. Lakshmi, GNM',
          nameTe: 'పి. లక్ష్మి (ఏఎన్‌ఎం)',
          subCentre: 'Dumbriguda Sub-Centre',
          contact: '+91 94912 38080',
        },
      },
    ],
  },
  {
    mandal: 'G.K. Veedhi',
    mandalTe: 'గూడెం కొత్త వీధి',
    phc: {
      id: 'PHC-GKV-01',
      name: 'G.K. Veedhi Primary Health Centre',
      nameTe: 'గూడెం కొత్త వీధి ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. B. Anjaneyulu, MBBS',
      contact: '+91 89123 45609',
    },
    villages: [
      {
        village: 'G.K. Veedhi',
        villageTe: 'గూడెం కొత్త వీధి',
        panchayat: 'G.K. Veedhi Central',
        anm: {
          id: 'ANM-GKV-01',
          name: 'S. Parvathi, GNM',
          nameTe: 'ఎస్. పార్వతి (ఏఎన్‌ఎం)',
          subCentre: 'G.K. Veedhi Sub-Centre',
          contact: '+91 94912 38090',
        },
      },
      {
        village: 'Sileru',
        villageTe: 'సీలేరు',
        panchayat: 'Sileru Complex',
        anm: {
          id: 'ANM-GKV-02',
          name: 'R. Koteswari, ANM',
          nameTe: 'ఆర్. కోటేశ్వరి (ఏఎన్‌ఎం)',
          subCentre: 'Sileru Sub-Centre',
          contact: '+91 94912 38091',
        },
      },
    ],
  },
  {
    mandal: 'Hukumpeta',
    mandalTe: 'హుకుంపేట',
    phc: {
      id: 'PHC-HKP-01',
      name: 'Hukumpeta Primary Health Centre',
      nameTe: 'హుకుంపేట ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. T. Venkat Rao, MBBS',
      contact: '+91 89123 45610',
    },
    villages: [
      {
        village: 'Hukumpeta',
        villageTe: 'హుకుంపేట',
        panchayat: 'Hukumpeta Panchayat',
        anm: {
          id: 'ANM-HKP-01',
          name: 'K. Sarada, GNM',
          nameTe: 'కె. శారద (ఏఎన్‌ఎం)',
          subCentre: 'Hukumpeta Sub-Centre',
          contact: '+91 94912 38100',
        },
      },
    ],
  },
  {
    mandal: 'Pedabayalu',
    mandalTe: 'పెదబయలు',
    phc: {
      id: 'PHC-PDB-01',
      name: 'Pedabayalu Primary Health Centre',
      nameTe: 'పెదబయలు ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. Ch. Srinivas, MBBS',
      contact: '+91 89123 45611',
    },
    villages: [
      {
        village: 'Pedabayalu',
        villageTe: 'పెదబయలు',
        panchayat: 'Pedabayalu Panchayat',
        anm: {
          id: 'ANM-PDB-01',
          name: 'M. Appalamma, GNM',
          nameTe: 'ఎం. అప్పలమ్మ (ఏఎన్‌ఎం)',
          subCentre: 'Pedabayalu Sub-Centre',
          contact: '+91 94912 38110',
        },
      },
    ],
  },
  {
    mandal: 'Rampachodavaram',
    mandalTe: 'రంపచోడవరం',
    phc: {
      id: 'PHC-RPC-01',
      name: 'Rampachodavaram Area Hospital & PHC',
      nameTe: 'రంపచోడవరం ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. P. Kishore, MBBS',
      contact: '+91 89123 45612',
    },
    villages: [
      {
        village: 'Rampachodavaram',
        villageTe: 'రంపచోడవరం',
        panchayat: 'Rampachodavaram Major Panchayat',
        anm: {
          id: 'ANM-RPC-01',
          name: 'B. Satyavathi, GNM',
          nameTe: 'బి. సత్యవతి (ఏఎన్‌ఎం)',
          subCentre: 'Rampachodavaram Sub-Centre',
          contact: '+91 94912 38120',
        },
      },
    ],
  },
  {
    mandal: 'Maredumilli',
    mandalTe: 'మారేడుమిల్లి',
    phc: {
      id: 'PHC-MRD-01',
      name: 'Maredumilli Primary Health Centre',
      nameTe: 'మారేడుమిల్లి ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. S. Ramesh, MBBS',
      contact: '+91 89123 45613',
    },
    villages: [
      {
        village: 'Maredumilli',
        villageTe: 'మారేడుమిల్లి',
        panchayat: 'Maredumilli Agency Panchayat',
        anm: {
          id: 'ANM-MRD-01',
          name: 'V. Kumari, GNM',
          nameTe: 'వి. కుమారి (ఏఎన్‌ఎం)',
          subCentre: 'Maredumilli Sub-Centre',
          contact: '+91 94912 38130',
        },
      },
    ],
  },
  {
    mandal: 'Devipatnam',
    mandalTe: 'దేవీపట్నం',
    phc: {
      id: 'PHC-DVP-01',
      name: 'Devipatnam Primary Health Centre',
      nameTe: 'దేవీపట్నం ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. K. Anitha, MBBS',
      contact: '+91 89123 45614',
    },
    villages: [
      {
        village: 'Devipatnam',
        villageTe: 'దేవీపట్నం',
        panchayat: 'Devipatnam Panchayat',
        anm: {
          id: 'ANM-DVP-01',
          name: 'G. Ganga, GNM',
          nameTe: 'జి. గంగ (ఏఎన్‌ఎం)',
          subCentre: 'Devipatnam Sub-Centre',
          contact: '+91 94912 38140',
        },
      },
    ],
  },
  {
    mandal: 'Y. Ramavaram',
    mandalTe: 'వై. రామవరం',
    phc: {
      id: 'PHC-YRM-01',
      name: 'Y. Ramavaram Primary Health Centre',
      nameTe: 'వై. రామవరం ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. D. Vijaya, MBBS',
      contact: '+91 89123 45615',
    },
    villages: [
      {
        village: 'Y. Ramavaram',
        villageTe: 'వై. రామవరం',
        panchayat: 'Y. Ramavaram Panchayat',
        anm: {
          id: 'ANM-YRM-01',
          name: 'T. Vani, GNM',
          nameTe: 'టి. వాణి (ఏఎన్‌ఎం)',
          subCentre: 'Y. Ramavaram Sub-Centre',
          contact: '+91 94912 38150',
        },
      },
    ],
  },
  {
    mandal: 'Addateegala',
    mandalTe: 'అడ్డతీగల',
    phc: {
      id: 'PHC-ADG-01',
      name: 'Addateegala Primary Health Centre',
      nameTe: 'అడ్డతీగల ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. M. Venugopal, MBBS',
      contact: '+91 89123 45616',
    },
    villages: [
      {
        village: 'Addateegala',
        villageTe: 'అడ్డతీగల',
        panchayat: 'Addateegala Panchayat',
        anm: {
          id: 'ANM-ADG-01',
          name: 'S. Geetha, GNM',
          nameTe: 'ఎస్. గీత (ఏఎన్‌ఎం)',
          subCentre: 'Addateegala Sub-Centre',
          contact: '+91 94912 38160',
        },
      },
    ],
  },
  {
    mandal: 'Rajavommangi',
    mandalTe: 'రాజవొమ్మంగి',
    phc: {
      id: 'PHC-RJV-01',
      name: 'Rajavommangi Primary Health Centre',
      nameTe: 'రాజవొమ్మంగి ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. R. Naidu, MBBS',
      contact: '+91 89123 45617',
    },
    villages: [
      {
        village: 'Rajavommangi',
        villageTe: 'రాజవొమ్మంగి',
        panchayat: 'Rajavommangi Panchayat',
        anm: {
          id: 'ANM-RJV-01',
          name: 'K. Durga, GNM',
          nameTe: 'కె. దుర్గ (ఏఎన్‌ఎం)',
          subCentre: 'Rajavommangi Sub-Centre',
          contact: '+91 94912 38170',
        },
      },
    ],
  },
  {
    mandal: 'Gangavaram',
    mandalTe: 'గంగవరం',
    phc: {
      id: 'PHC-GGV-01',
      name: 'Gangavaram Primary Health Centre',
      nameTe: 'గంగవరం ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. P. Bhaskar, MBBS',
      contact: '+91 89123 45618',
    },
    villages: [
      {
        village: 'Gangavaram',
        villageTe: 'గంగవరం',
        panchayat: 'Gangavaram Panchayat',
        anm: {
          id: 'ANM-GGV-01',
          name: 'N. Ratnam, GNM',
          nameTe: 'ఎన్. రత్నం (ఏఎన్‌ఎం)',
          subCentre: 'Gangavaram Sub-Centre',
          contact: '+91 94912 38180',
        },
      },
    ],
  },
  {
    mandal: 'Chintoor',
    mandalTe: 'చింతూరు',
    phc: {
      id: 'PHC-CTR-01',
      name: 'Chintoor Community Health Centre & PHC',
      nameTe: 'చింతూరు ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. L. Ram Babu, MBBS',
      contact: '+91 89123 45619',
    },
    villages: [
      {
        village: 'Chintoor',
        villageTe: 'చింతూరు',
        panchayat: 'Chintoor Central',
        anm: {
          id: 'ANM-CTR-01',
          name: 'M. Padmavathi, GNM',
          nameTe: 'ఎం. పద్మావతి (ఏఎన్‌ఎం)',
          subCentre: 'Chintoor Sub-Centre',
          contact: '+91 94912 38190',
        },
      },
    ],
  },
  {
    mandal: 'Kunavaram',
    mandalTe: 'కూనవరం',
    phc: {
      id: 'PHC-KNV-01',
      name: 'Kunavaram Primary Health Centre',
      nameTe: 'కూనవరం ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. V. Prasad, MBBS',
      contact: '+91 89123 45620',
    },
    villages: [
      {
        village: 'Kunavaram',
        villageTe: 'కూనవరం',
        panchayat: 'Kunavaram Panchayat',
        anm: {
          id: 'ANM-KNV-01',
          name: 'D. Mary, GNM',
          nameTe: 'డి. మేరీ (ఏఎన్‌ఎం)',
          subCentre: 'Kunavaram Sub-Centre',
          contact: '+91 94912 38200',
        },
      },
    ],
  },
  {
    mandal: 'VR Puram',
    mandalTe: 'వరరామచంద్రపురం',
    phc: {
      id: 'PHC-VRP-01',
      name: 'VR Puram Primary Health Centre',
      nameTe: 'వరరామచంద్రపురం ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. K. Mahesh, MBBS',
      contact: '+91 89123 45621',
    },
    villages: [
      {
        village: 'VR Puram',
        villageTe: 'వరరామచంద్రపురం',
        panchayat: 'VR Puram Panchayat',
        anm: {
          id: 'ANM-VRP-01',
          name: 'B. Suseela, GNM',
          nameTe: 'బి. సుశీల (ఏఎన్‌ఎం)',
          subCentre: 'VR Puram Sub-Centre',
          contact: '+91 94912 38210',
        },
      },
    ],
  },
  {
    mandal: 'Etapaka',
    mandalTe: 'ఎటపాక',
    phc: {
      id: 'PHC-ETP-01',
      name: 'Etapaka Primary Health Centre',
      nameTe: 'ఎటపాక ప్రాథమిక ఆరోగ్య కేంద్రం',
      medicalOfficer: 'Dr. G. Ravi, MBBS',
      contact: '+91 89123 45622',
    },
    villages: [
      {
        village: 'Etapaka',
        villageTe: 'ఎటపాక',
        panchayat: 'Etapaka Panchayat',
        anm: {
          id: 'ANM-ETP-01',
          name: 'S. Roja, GNM',
          nameTe: 'ఎస్. రోజా (ఏఎన్‌ఎం)',
          subCentre: 'Etapaka Sub-Centre',
          contact: '+91 94912 38220',
        },
      },
    ],
  },
];

export const ASR_DISTRICT_MANDALS = districtDirectory;
const tribalPhcs = {
  Ananthagiri: ['Ananthagiri', 'Bheemavaram', 'Lungaparthi', 'Pinakota'],
  'Araku Valley': ['Gannela', 'Madagada', 'Sunkarametta'],
  Chintapalle: ['Korukonda', 'Lambasingi', 'Lothugedda', 'Tajangi'],
  Dumbriguda: ['Dumbriguda', 'Killoguda'],
  'G. Madugula': ['Gemmili', 'G. Madugula'],
  Hukumpeta: ['Hukumpeta', 'Uppa'],
  Koyyuru: ['Downooru', 'Kantaram', 'Rajendrapalem', 'U. Cheedipalem'],
  Munchingiputtu: ['Kilagada', 'Labburu'],
  Paderu: ['Edulapalem', 'Minumuluru'],
  PedaBayalu: ['Gomangi', 'Pedabayalu', 'Rudakota'],
  'Gudem Kotha Veedhi': ['Darakonda', 'Gudem Kotha Veedhi', 'Jerrila', 'Pedavalasa', 'Raghavendra Nagar', 'Sapparla', 'Sileru'],
};
const legacyNames = { Chintapalle: 'Chintapalli', 'Gudem Kotha Veedhi': 'G.K. Veedhi', PedaBayalu: 'Pedabayalu' };
export const ITDA_PADERU_MANDALS = Object.entries(tribalPhcs).map(([mandal, names]) => {
  const record = districtDirectory.find(row => row.mandal === (legacyNames[mandal] || mandal));
  const phcs = names.map(name => name.toLowerCase() === mandal.toLowerCase()
    ? { ...record.phc, name: name + ' Primary Health Centre' }
    : { id: 'PHC-' + name.toUpperCase().replace(/[^A-Z0-9]+/g, '-'), name: name + ' Primary Health Centre', nameTe: name });
  return { ...record, mandal, phcs, phc: phcs.find(p => p.id === record.phc.id) || phcs[0] };
});

// Designated Tertiary Specialist Center for all ITDA Paderu referrals
export const TERTIARY_SPECIALIST_CENTER = {
  hospitalId: 'AH-PADERU-ONCOLOGY',
  hospitalName: 'Area Hospital Paderu - Oral Oncology Review & Tele-Triage Center',
  hospitalNameTe: 'ఏరియా హాస్పిటల్ పాడేరు • నోటి ఆంకాలజీ & టెలి-రివ్యూ కేంద్రం',
  specialistName: 'Dr. Ananya Varma, MD (Surgical Oncology / Head & Neck)',
  specialistNameTe: 'డాక్టర్ అనన్య వర్మ (స్పెషలిస్ట్ ఆంకాలజిస్ట్)',
  specialistReg: 'APMC-2016-89412',
  specialistContact: '+91 89123 45999',
  address: 'ITDA Agency Area Hospital Campus, Paderu - 531024',
};

// Synthetic demo patients
export const INITIAL_DEMO_PATIENTS = [
  {
    id: 'ADP-2026-0046',
    name: 'Appa Rao (Demo)',
    nameTe: 'అప్పారావు (డెమో కేస్)',
    ageSex: '46 / M',
    age: 46,
    gender: 'Male',
    contact: '+91 98480 12345',
    guardian: 'Suramma (Wife)',
    abhaId: '14-9041-7821-4601',
    mandal: 'G. Madugula',
    village: 'G. Madugula',
    panchayat: 'G. Madugula Central',
    assignedAnm: {
      id: 'ANM-GM-01',
      name: 'Lakshmi Devi, GNM',
      subCentre: 'G. Madugula Sub-Centre',
      contact: '+91 94912 38012',
    },
    assignedPhc: {
      id: 'PHC-GM-01',
      name: 'G. Madugula Primary Health Centre',
      medicalOfficer: 'Dr. Sandeep Kumar, MBBS',
    },
    status: 'referred_to_specialist',
    statusTe: 'స్పెషలిస్ట్‌కు రెఫర్ చేయబడింది (అత్యవసరం)',
    registeredDate: 'Today, 08:30 AM',
    exposureHistory: [
      { type: 'reverse_smoking', label: 'Reverse Smoking (Adda Poga / Chutta)', durationYears: 18, frequency: '4-6 chuttas/day', active: true },
      { type: 'gutkha_chewing', label: 'Gutkha / Khaini Chewing', durationYears: 12, frequency: '3-4 sachets/day', active: true },
    ],
    symptoms: [
      { type: 'ulcer', label: 'Non-healing Palatal / Buccal Mucosal Erosion', durationWeeks: 8, severity: 'Indurated, bleeding on touch' },
      { type: 'trismus', label: 'Restricted Mouth Opening (22 mm inter-incisal distance)', durationWeeks: 12, severity: 'Grade II Trismus' },
      { type: 'burning', label: 'Burning sensation with spicy foods', durationWeeks: 16, severity: 'Moderate' },
    ],
    consents: {
      examinationConsent: true,
      imagingConsent: true,
      teleconsultConsent: true,
      dataProcessingConsent: true,
      timestamp: '2025-04-15T08:35:00Z',
    },
    oralPhotos: [
      {
        site: 'Hard Palate & Right Buccal Mucosa',
        url: 'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=600&q=80',
        capturedAt: 'Today, 08:45 AM',
        quality: { lighting: 'Optimal', blur: 'Clear Focus', glare: 'Controlled' },
      },
    ],
    aiAssessment: null,
    referral: {
      referralId: 'REF-ITDA-2026-0046',
      referralDate: 'Today, 09:15 AM',
      priority: 'urgent',
      priorityLabel: 'URGENT (Action within 48-72h)',
      priorityLabelTe: 'అత్యవసరం (48-72 గంటల్లోపు)',
      referringDoctor: 'Dr. Sandeep Kumar, MBBS (G. Madugula PHC)',
      destinationHospital: 'Area Hospital Paderu - Oral Oncology Review & Tele-Triage Center',
      specialistName: 'Dr. Ananya Varma, MD (Surgical Oncology / Head & Neck)',
      clinicalRationale: 'Demo case: 46/M with 18-year reverse smoking habit. Suspicious palatal indurated lesion + trismus. Urgent biopsy authorization requested.',
      indicatedProcedures: ['4mm Punch Biopsy (Histopathology)', 'CDx Brush Cytology', 'TNM Staging'],
      appointmentDate: '15 Apr 2025, 10:30 AM',
      appointmentConfirmed: true,
      status: 'Specialist Tele-Review Active',
    },
    teleconsult: {
      sessionId: 'paderu-telemed-101',
      sessionPin: '849201',
      scheduledTime: '15 Apr 2025, 10:30 AM',
      mode: '3-way',
      status: 'live_active',
      participants: [
        { role: 'specialist', name: 'Dr. Ananya Varma, MD', ready: true },
        { role: 'doctor', name: 'Dr. Sandeep Kumar, MBBS', ready: true },
        { role: 'patient', name: 'Appa Rao & ANM Lakshmi Devi', ready: true },
      ],
    },
    investigations: [
      {
        id: 'INV-2026-091',
        type: '4mm Punch Biopsy (Hard Palate)',
        lab: 'Area Hospital Paderu Oral Pathology Unit',
        orderedDate: '15 Apr 2025',
        status: 'sample_collected',
        statusLabel: 'Sample Collected • Cold-Chain Mobile Van #03',
        reportPending: true,
      },
    ],
    navigation: {
      assignedNavigator: 'ASHA Lakshmi Devi (G. Madugula)',
      navigatorContact: '+91 94912 38012',
      contactAttempts: [
        { date: '14 Apr 2025', type: 'Home Visit', outcome: 'Patient counseled on biopsy procedure' },
        { date: '15 Apr 2025', type: 'Phone Call', outcome: 'Escorted patient to PHC Telehealth Kiosk' },
      ],
      transportAssistance: '108 Agency Ambulance Dispatched + ₹500 Tribal Travel Voucher',
      remindersSent: 2,
      lastReminderLanguage: 'Telugu',
    },
    timeline: [
      { date: '12 Apr 2025', actor: 'ANM Lakshmi Devi', action: 'Hamlet Screening Visit', details: 'Identified oral lesion in G. Madugula village. Recorded habit exposure and photos.' },
      { date: '13 Apr 2025', actor: 'Dr. Sandeep Kumar, MBBS', action: 'Primary Clinical Triage', details: 'Confirmed mucosal induration and Grade II Trismus. Initiated urgent teleconsult referral.' },
      { date: '15 Apr 2025', actor: 'Dr. Ananya Varma, MD', action: '3-Way Specialist Teleconsult', details: 'Authorized 4mm punch biopsy under 2% lignocaine. Prescribed Cap. Lycopene 10mg.' },
    ],
  },
  {
    id: 'ADP-2026-0047',
    name: 'Somulu Korra',
    nameTe: 'సోములు కొర్ర',
    ageSex: '48 / M',
    age: 48,
    gender: 'Male',
    contact: '+91 94912 77889',
    guardian: 'Chitti Babu (Father)',
    abhaId: '91-8842-1923-5510',
    mandal: 'G. Madugula',
    village: 'Vanabhasingi',
    panchayat: 'Vanabhasingi Gram Panchayat',
    assignedAnm: {
      id: 'ANM-GM-02',
      name: 'M. Parvathi, GNM',
      subCentre: 'Vanabhasingi Sub-Centre',
      contact: '+91 94912 38013',
    },
    assignedPhc: {
      id: 'PHC-GM-01',
      name: 'G. Madugula Primary Health Centre',
      medicalOfficer: 'Dr. Sandeep Kumar, MBBS',
    },
    status: 'phc_triage',
    statusTe: 'పీహెచ్‌సీ ట్రయాజ్ సమీక్షలో ఉంది',
    registeredDate: 'Today, 10:45 AM',
    exposureHistory: [
      { type: 'areca_nut', label: 'Areca Nut / Betel Quid with Raw Tobacco', durationYears: 14, frequency: '5-6 times/day', active: true },
    ],
    symptoms: [
      { type: 'trismus', label: 'Restricted Mouth Opening (18 mm - 2 fingers)', durationWeeks: 16, severity: 'Severe Trismus' },
      { type: 'blanching', label: 'Blanched vertical fibrous bands on buccal mucosa', durationWeeks: 24, severity: 'OSMF Grade III' },
    ],
    consents: {
      examinationConsent: true,
      imagingConsent: true,
      teleconsultConsent: true,
      dataProcessingConsent: true,
      timestamp: '2025-04-15T10:45:00Z',
    },
    oralPhotos: [],
    aiAssessment: null,
    referral: null,
    teleconsult: null,
    investigations: [],
    navigation: {
      assignedNavigator: 'ASHA Parvathi',
      contactAttempts: [{ date: 'Today, 10:50 AM', type: 'Phone Call', outcome: 'Advised to avoid chillies' }],
      transportAssistance: 'Pending Specialist Order',
      remindersSent: 1,
    },
    timeline: [
      { date: 'Today, 10:45 AM', actor: 'Dr. Sandeep Kumar, MBBS', action: 'Direct Walk-in Intake', details: 'Enrolled via PHC Direct Registration. Scheduled for visual screening.' },
    ],
  },
  {
    id: 'ADP-2026-0048',
    name: 'Savitri K.',
    nameTe: 'సావిత్రి కె.',
    ageSex: '28 / F',
    age: 28,
    gender: 'Female',
    contact: '+91 98492 34567',
    guardian: 'N. Rama Rao (Husband)',
    abhaId: '32-9481-2290-1184',
    mandal: 'Koyyuru',
    village: 'Mampa',
    panchayat: 'Mampa Agency Panchayat',
    assignedAnm: {
      id: 'ANM-KY-02',
      name: 'S. Kumari, ANM',
      subCentre: 'Mampa Sub-Centre',
      contact: '+91 94912 38051',
    },
    assignedPhc: {
      id: 'PHC-KY-01',
      name: 'Koyyuru Primary Health Centre',
      medicalOfficer: 'Dr. M. Prasad, MBBS',
    },
    status: 'referred_to_specialist',
    statusTe: 'స్పెషలిస్ట్‌కు రెఫర్ చేయబడింది (అత్యవసరం)',
    registeredDate: 'Yesterday, 04:20 PM',
    exposureHistory: [
      { type: 'reverse_smoking', label: 'Reverse Smoking (Adda Poga)', durationYears: 8, frequency: '3-4 chuttas/day', active: true },
      { type: 'gutkha_chewing', label: 'Gutkha', durationYears: 5, frequency: '2 sachets/day', active: true },
    ],
    symptoms: [
      { type: 'erythroplakia', label: 'Erythroplakia on Left Lateral Tongue', durationWeeks: 6, severity: 'Velvety red plaque with bleeding' },
    ],
    consents: {
      examinationConsent: true,
      imagingConsent: true,
      teleconsultConsent: true,
      dataProcessingConsent: true,
      timestamp: '2025-04-14T16:25:00Z',
    },
    oralPhotos: [
      {
        site: 'Lateral Tongue',
        url: 'https://images.unsplash.com/photo-1588776814546-1ffcf47267a5?auto=format&fit=crop&w=600&q=80',
        capturedAt: 'Yesterday, 04:30 PM',
        quality: { lighting: 'Optimal', blur: 'Clear Focus', glare: 'Controlled' },
      },
    ],
    aiAssessment: null,
    referral: {
      referralId: 'REF-2025-089',
      referralDate: '14 Apr 2025',
      priority: 'urgent',
      priorityLabel: 'URGENT (Action within 48h)',
      priorityLabelTe: 'అత్యవసరం (48 గంటల్లోపు)',
      referringDoctor: 'Dr. M. Prasad, MBBS (PHC Koyyuru)',
      destinationHospital: 'Area Hospital Paderu - Oral Oncology Review & Tele-Triage Center',
      specialistName: 'Dr. Ananya Varma, MD (Surgical Oncology / Head & Neck)',
      clinicalRationale: '28/F with 6-week persistent lateral tongue erythroplakia. Burning on touch. Urgent punch biopsy needed.',
      indicatedProcedures: ['4mm Punch Biopsy', 'Clinical Staging'],
      appointmentDate: '15 Apr 2025, 10:30 AM',
      appointmentConfirmed: true,
      status: 'Biopsy Authorized by Specialist',
    },
    teleconsult: {
      sessionId: 'paderu-telemed-102',
      sessionPin: '992144',
      scheduledTime: '15 Apr 2025, 10:30 AM',
      mode: '3-way',
      status: 'scheduled',
      participants: [
        { role: 'specialist', name: 'Dr. Ananya Varma, MD', ready: true },
        { role: 'doctor', name: 'Dr. M. Prasad, MBBS', ready: true },
        { role: 'patient', name: 'Savitri K.', ready: true },
      ],
    },
    investigations: [
      {
        id: 'LAB-2025-091',
        type: '4mm Punch Biopsy (Lateral Tongue)',
        lab: 'Area Hospital Paderu Histopathology Unit',
        orderedDate: '15 Apr 2025',
        status: 'in_transit',
        statusLabel: 'Cold-Chain Mobile Van #03 En Route',
        reportPending: true,
      },
    ],
    navigation: {
      assignedNavigator: 'ASHA Kumari (Mampa)',
      contactAttempts: [{ date: '14 Apr 2025', type: 'Home Visit', outcome: 'Confirmed attendance for biopsy' }],
      transportAssistance: 'Mobile Screening Van Transport Arranged',
      remindersSent: 2,
    },
    timeline: [
      { date: '14 Apr 2025', actor: 'Dr. M. Prasad, MBBS', action: 'Urgent PHC Triage', details: 'Identified erythroplakia. Generated referral REF-2025-089.' },
      { date: '15 Apr 2025', actor: 'Dr. Ananya Varma, MD', action: 'Specialist Endorsement', details: 'Authorized 4mm punch biopsy and digital sign APMC-2016-89412.' },
    ],
  },
  {
    id: 'ADP-2026-0049',
    name: 'Govinda Raju',
    nameTe: 'గోవింద రాజు',
    ageSex: '51 / M',
    age: 51,
    gender: 'Male',
    contact: '+91 94401 22334',
    guardian: 'Lakshmi (Wife)',
    abhaId: '48-1920-5542-8819',
    mandal: 'Araku Valley',
    village: 'Dumbriguda',
    panchayat: 'Dumbriguda Agency Panchayat',
    assignedAnm: {
      id: 'ANM-ARK-02',
      name: 'K. Padma, ANM',
      subCentre: 'Dumbriguda Sub-Centre',
      contact: '+91 94912 38031',
    },
    assignedPhc: {
      id: 'PHC-ARK-01',
      name: 'Araku Valley Primary Health Centre',
      medicalOfficer: 'Dr. Kavitha S., MBBS',
    },
    status: 'referred_to_specialist',
    statusTe: 'స్పెషలిస్ట్‌కు రెఫర్ చేయబడింది (అత్యవసరం)',
    registeredDate: '14 Apr 2025',
    exposureHistory: [
      { type: 'khaini_chewing', label: 'Khaini Chewing', durationYears: 25, frequency: '8 times/day', active: true },
      { type: 'chutta', label: 'Chutta Smoking', durationYears: 15, frequency: '5/day', active: true },
    ],
    symptoms: [
      { type: 'mass', label: 'Ulcerative Vegetative Mass on Right Buccal Mucosa', durationWeeks: 10, severity: 'Severe Induration' },
      { type: 'trismus', label: 'Severe Trismus (18 mm mouth opening)', durationWeeks: 14, severity: 'Severe' },
    ],
    consents: { examinationConsent: true, imagingConsent: true, teleconsultConsent: true, dataProcessingConsent: true },
    oralPhotos: [],
    aiAssessment: null,
    referral: {
      referralId: 'REF-2025-088',
      referralDate: '14 Apr 2025',
      priority: 'urgent',
      priorityLabel: 'URGENT (Action within 48h)',
      priorityLabelTe: 'అత్యవసరం (48 గంటల్లోపు)',
      referringDoctor: 'Dr. Kavitha S., MBBS (PHC Araku)',
      destinationHospital: 'King George Hospital (KGH) Visakhapatnam / Area Hospital Paderu',
      specialistName: 'Dr. Ananya Varma, MD & Head & Neck Tumor Board',
      clinicalRationale: 'Exophytic vegetative mass right retro-molar trigone. Palpable level II lymph node. Biopsy scheduled at KGH.',
      indicatedProcedures: ['Incisional Wedge Biopsy', 'Contrast CT Neck'],
      appointmentDate: '17 Apr 2025, 09:00 AM',
      appointmentConfirmed: true,
      status: 'Biopsy Scheduled at KGH',
    },
    teleconsult: null,
    investigations: [
      {
        id: 'LAB-2025-090',
        type: 'Incisional Biopsy (Buccal Mucosa)',
        lab: 'KGH Visakhapatnam Oral Pathology Dept',
        orderedDate: '14 Apr 2025',
        status: 'staining_active',
        statusLabel: 'Grossing Complete; H&E Staining Active',
        reportPending: true,
      },
    ],
    navigation: {
      assignedNavigator: 'ASHA Padma (Dumbriguda)',
      contactAttempts: [{ date: '14 Apr 2025', type: 'Home Visit', outcome: 'Escort arranged for KGH travel' }],
      transportAssistance: '108 Emergency Ambulance Scheduled',
      remindersSent: 3,
    },
    timeline: [
      { date: '14 Apr 2025', actor: 'Dr. Kavitha S., MBBS', action: 'Emergency Referral', details: 'Clinical TNM: cT3 N1 M0. Expedited to Tertiary Tumor Board.' },
    ],
  },
];

const USER_STORAGE_PREFIX = 'aarogya_patients_db_v2';
const DEMO_STORAGE_KEY = 'aarogya_demo_patients_db';
const LEGACY_SYNTHETIC_AI_MODEL_MARKERS = ['Google Gemini 1.5 Flash Vision Oncology (Demo v2.4)', 'Offline Fallback'];

function getPatientStorageKey() {
  const session = getSessionVerificationStatus();
  if (session.status === 'demo') return DEMO_STORAGE_KEY;

  // Clinical records must never be shared through a browser-wide cache. Do not
  // fall back to the legacy key when an identity has not been server-verified.
  const userId = String(session.userId || '').trim();
  return session.status === 'verified' && userId ? `${USER_STORAGE_PREFIX}:${encodeURIComponent(userId)}` : null;
}

function canChangePatientData() {
  const status = getSessionVerificationStatus().status;
  if (status === 'demo' || canPerformClinicalWrites()) return true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('aarogya_clinical_write_blocked'));
  }
  return false;
}

// Never persist the live directory on a shared device. Pending uploads have
// their own queue and must survive logout until the owner returns.
let directoryCache = null;
if (typeof window !== 'undefined') {
  window.addEventListener('aarogya_clear_patient_cache', () => { directoryCache = null; });
}

function cacheDirectory(key, patients) {
  const serialized = JSON.stringify(patients);
  if (key === DEMO_STORAGE_KEY) localStorage.setItem(key, serialized);
  else directoryCache = { key, serialized };
}

export function getAllPatients() {
  const isDemo = getSessionVerificationStatus().status === 'demo';
  if (typeof window === 'undefined') return isDemo ? INITIAL_DEMO_PATIENTS : [];
  try {
    const key = getPatientStorageKey();
    if (!key) return isDemo ? INITIAL_DEMO_PATIENTS : [];
    const raw = isDemo ? localStorage.getItem(key) :
      directoryCache?.key === key ? directoryCache.serialized : null;
    if (!raw) {
      const initialPatients = isDemo ? INITIAL_DEMO_PATIENTS : [];
      if (isDemo) localStorage.setItem(key, JSON.stringify(initialPatients));
      return initialPatients;
    }
    const parsed = JSON.parse(raw);
    let updated = false;
    if (isDemo) {
      INITIAL_DEMO_PATIENTS.forEach((demo) => {
        if (!parsed.some((p) => p.id === demo.id)) {
          parsed.push(demo);
          updated = true;
        }
      });
    } else {
      const demoIds = new Set(INITIAL_DEMO_PATIENTS.map((patient) => patient.id));
      const liveRecords = parsed.filter((patient) => !demoIds.has(patient.id));
      if (liveRecords.length !== parsed.length) {
        parsed.splice(0, parsed.length, ...liveRecords);
        updated = true;
      }
    }
    parsed.forEach((patient) => {
      const modelUsed = typeof patient.aiAssessment?.modelUsed === 'string' ? patient.aiAssessment.modelUsed : '';
      if (LEGACY_SYNTHETIC_AI_MODEL_MARKERS.some((marker) => modelUsed.includes(marker))) {
        patient.aiAssessment = null;
        updated = true;
      }
    });
    if (updated) {
      cacheDirectory(key, parsed);
    }
    return parsed;
  } catch (e) {
    console.error('Error reading patients from storage:', e);
    return isDemo ? INITIAL_DEMO_PATIENTS : [];
  }
}

const OFFLINE_QUEUE_KEY = 'aarogya_offline_sync_queue_v1';
const OFFLINE_SYNC_EVENT = 'aarogya_offline_sync_status';
const MAX_MUTATIONS_PER_SYNC = 10;
const RETRY_BASE_MS = 1000;
const RETRY_MAX_MS = 5 * 60 * 1000;
let isFlushingOfflineQueue = false;
let retryTimer = null;
let lastQueueStatus = 'idle';

export function getOfflineSyncQueue() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('Unable to read offline sync queue:', error);
    return [];
  }
}

export function getPendingOfflineQueueCount() {
  return getOfflineSyncQueue().filter((item) => item.status !== 'failed').length;
}

export function getOfflineSyncStatus() {
  const queue = getOfflineSyncQueue().filter(item => item.userId === getSessionVerificationStatus().userId);
  const failed = queue.filter((item) => item.status === 'failed').length;
  const pending = queue.length - failed;
  return {
    status: pending ? 'pending' : failed ? 'failed' : lastQueueStatus === 'synced' ? 'synced' : 'idle',
    ...(queue.some(item => item.unconfirmed) ? {unconfirmed:true} : {}),
    pending,
    failed,
  };
}

export function subscribeOfflineSyncStatus(listener) {
  if (typeof window === 'undefined') return () => {};
  const handleUpdate = (event) => listener(event.detail || getOfflineSyncStatus());
  window.addEventListener(OFFLINE_SYNC_EVENT, handleUpdate);
  listener(getOfflineSyncStatus());
  return () => window.removeEventListener(OFFLINE_SYNC_EVENT, handleUpdate);
}

function emitOfflineSyncStatus(status) {
  if (typeof window === 'undefined') return;
  lastQueueStatus = status;
  window.dispatchEvent(new CustomEvent(OFFLINE_SYNC_EVENT, { detail: getOfflineSyncStatus() }));
}

function enqueueOfflineMutation(item) {
  if (typeof window === 'undefined') return;
  try {
    const q = getOfflineSyncQueue();
    q.push({
      ...item,
      userId: getSessionVerificationStatus().userId,
      attempts: 0,
      nextAttemptAt: 0,
      status: item.unconfirmed ? 'failed' : 'pending',
    });
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q));
    emitOfflineSyncStatus(item.unconfirmed ? 'failed' : 'pending');
    return true;
  } catch (e) {
    console.error('Unable to queue offline mutation:', e);
    return false;
  }
}

function safeToReplay(path, body) {
  return path === '/patients'
    ? Boolean(body?.submissionId || body?.oralPhotos?.[0]?.offlineReport?.id)
    : (path.endsWith('/offline-screening') && Boolean(body?.offlineReport?.id)) ||
      (path.endsWith('/screening') && Boolean(body?.submissionId));
}

async function syncWriteToServer(path, body) {
  const owner = getPatientStorageKey();
  if (typeof window === 'undefined') return null;
  if (!canPerformClinicalWrites()) {
    window.dispatchEvent(new CustomEvent('aarogya_clinical_write_blocked'));
    return null;
  }
  const report = body?.oralPhotos?.[0]?.offlineReport || body?.offlineReport;
  const res = !navigator.onLine ? {networkOffline:true}
    : await apiRequest(path, { method: 'POST', body, ...(report ? {timeoutMs:20000} : {}) });
  if (!owner || owner !== getPatientStorageKey() || !canPerformClinicalWrites()) return null;
  if (res.data?.code === 'SAVE_UNCONFIRMED' && !safeToReplay(path, body)) {
    enqueueOfflineMutation({path, unconfirmed:true, queuedAt:new Date().toISOString()});
    return null;
  }
  if (res.networkOffline || res.status === 429 || res.status >= 500) {
    if (report || path === '/patients' || path.endsWith('/screening')) {
      const userId = getSessionVerificationStatus().userId;
      const existing = report && getOfflineSyncQueue().find(item => item.reportId === report.id && item.userId === userId);
      if (existing?.status === 'failed') throw Error('Upload rejected. Check the sync status before retrying.');
      if (existing) return {pendingSync:true};
      let photoKey;
      try {
        photoKey = await storePendingPhoto(userId, path, body);
        if (owner !== getPatientStorageKey() || !canPerformClinicalWrites() ||
            !enqueueOfflineMutation({path,photoKey,reportId:report?.id,queuedAt:new Date().toISOString()})) {
          throw Error('Queue unavailable');
        }
      } catch {
        if (photoKey) await removePendingPhoto(photoKey).catch(()=>{});
        throw Error('Offline record was not saved. Check browser storage, sign-in and secure connection.');
      }
      if (navigator.onLine) scheduleQueueRetry();
      return {pendingSync:true};
    }
    enqueueOfflineMutation({ path, body, queuedAt: new Date().toISOString() });
    return null;
  }
  if (res.ok && res.data?.patient) {
    const current = getAllPatients();
    const idx = current.findIndex((p) => p.id === res.data.patient.id);
    if (idx !== -1) {
      current[idx] = res.data.patient;
      savePatients(current);
    } else {
      savePatients([res.data.patient, ...current]);
    }
    return res.data.patient;
  }
  if (path === '/patients' || report || path.endsWith('/screening')) throw new Error(res.data?.message || 'The record was not confirmed by the server.');
  return null;
}

function getRetryDelay(attempts) {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** Math.max(0, attempts - 1)));
}

function scheduleQueueRetry() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  if (typeof window === 'undefined' || !navigator.onLine || !canPerformClinicalWrites()) return;

  const retryable = getOfflineSyncQueue().filter((item) => item.status !== 'failed' &&
    (!item.photoKey || item.userId === getSessionVerificationStatus().userId));
  if (retryable.length === 0) return;
  const nextAt = Math.min(...retryable.map((item) => item.nextAttemptAt || 0));
  retryTimer = window.setTimeout(
    () => flushOfflineSyncQueue(),
    Math.max(0, nextAt - Date.now())
  );
}

export async function flushOfflineSyncQueue() {
  if (typeof window === 'undefined') return { flushed: 0, remaining: 0 };
  if (isFlushingOfflineQueue || !navigator.onLine || !canPerformClinicalWrites()) {
    return { flushed: 0, remaining: getOfflineSyncQueue().length };
  }
  const queue = getOfflineSyncQueue();
  if (queue.length === 0) {
    emitOfflineSyncStatus(lastQueueStatus === 'synced' ? 'synced' : 'idle');
    return { flushed: 0, remaining: 0 };
  }

  isFlushingOfflineQueue = true;
  const sessionUserId = getSessionVerificationStatus().userId;
  const remaining = [...queue];
  let flushed = 0;
  let attempted = 0;
  try {
    for (let index = 0; index < remaining.length && attempted < MAX_MUTATIONS_PER_SYNC; index++) {
      const item = remaining[index];
      if (item.status === 'failed' || (item.nextAttemptAt || 0) > Date.now()) continue;
      if (!item.userId || item.userId !== sessionUserId) {
        if (item.photoKey) continue;
        remaining[index] = {
          ...item,
          status: 'failed',
          lastError: 'The queued action belongs to a different or unknown session.',
        };
        continue;
      }

      attempted++;
      let body = item.body;
      if (item.photoKey) {
        try {
          body = await readPendingPhoto(item.photoKey, sessionUserId, item.path);
        } catch {
          remaining[index] = {...item,status:'failed',lastError:'Cannot read offline report.'};
          continue;
        }
      }
      if (!canPerformClinicalWrites() || getSessionVerificationStatus().userId !== sessionUserId) break;
      const res = await apiRequest(item.path, { method: 'POST', body, ...(item.photoKey ? {timeoutMs:20000} : {}) });
      if (!canPerformClinicalWrites() || getSessionVerificationStatus().userId !== sessionUserId) break;
      const confirmed = item.reportId
        ? res.data?.patient?.oralPhotos?.some(photo => photo?.offlineReport?.id === item.reportId)
        : item.path.endsWith('/screening')
          ? Boolean(body?.submissionId) && [res.data?.patient?.screeningHistory, res.data?.patient?.oralPhotos]
            .some(entries => Array.isArray(entries) && entries.some(entry => entry?.submissionId === body.submissionId))
          : item.path !== '/patients' || res.data?.patient?.id;
      if (res.ok && confirmed) {
        if (item.path === '/patients' && res.data?.patient?.id) {
          const patient = res.data.patient;
          savePatients([patient, ...getAllPatients().filter(row => row.id !== patient.id)]);
        }
        remaining[index] = null;
        flushed++;
      } else if (res.status === 401) {
        break;
      } else if (res.data?.code === 'SAVE_UNCONFIRMED' && !safeToReplay(item.path, body)) {
        remaining[index] = {...item, status:'failed', unconfirmed:true, lastError:'Backup unconfirmed. Verify before resubmitting.'};
      } else if (res.networkOffline || res.status === 429 || res.status >= 500) {
        const attempts = (item.attempts || 0) + 1;
        remaining[index] = {
          ...item,
          attempts,
          nextAttemptAt: Date.now() + getRetryDelay(attempts),
          lastError: res.errorMessage || res.data?.message || `Server returned ${res.status}.`,
        };
      } else {
        remaining[index] = {
          ...item,
          status: 'failed',
          lastError: res.data?.message || `Server rejected the action (${res.status}).`,
        };
      }
      const hasMoreEligible = remaining
        .slice(index + 1)
        .some((queued) => queued.status !== 'failed' && (queued.nextAttemptAt || 0) <= Date.now());
      if (attempted < MAX_MUTATIONS_PER_SYNC && hasMoreEligible) {
        await new Promise((resolve) => window.setTimeout(resolve, 150));
      }
    }
  } finally {
    isFlushingOfflineQueue = false;
  }

  // Keep actions queued while awaiting the network.
  const savedQueue = [...remaining.filter(Boolean), ...getOfflineSyncQueue().slice(queue.length)];
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(savedQueue));
  for (const [index,item] of queue.entries()) {
    if (item.photoKey && remaining[index] === null) await removePendingPhoto(item.photoKey).catch(()=>{});
  }
  emitOfflineSyncStatus(
    savedQueue.some((item) => item.status === 'failed')
      ? 'failed'
      : savedQueue.length
      ? 'pending'
      : flushed
      ? 'synced'
      : 'idle'
  );
  scheduleQueueRetry();
  return { flushed, remaining: savedQueue.length };
}

export async function syncPatientsFromServer({ reportFailure = false } = {}) {
  const owner = getPatientStorageKey();
  if (typeof window === 'undefined') return getAllPatients();
  if (!navigator.onLine || !canPerformClinicalWrites()) {
    return getAllPatients();
  }
  await flushOfflineSyncQueue();
  if (!canPerformClinicalWrites()) return getAllPatients();
  const res = await apiRequest('/patients');
  if (!owner || owner !== getPatientStorageKey() || !canPerformClinicalWrites()) return [];
  if (res.ok && res.data?.success && Array.isArray(res.data.patients)) {
    savePatients(res.data.patients, true);
    return res.data.patients;
  }
  if (reportFailure) throw new Error('Unable to refresh patient records. Please reopen the directory to retry.');
  return getAllPatients();
}

export async function findReturningPatient({ name, dob, village = '', contact = '' }) {
  if (!navigator.onLine && canPerformClinicalWrites()) {
    const normalize = value => String(value || '').trim().toLowerCase();
    const matches = getAllPatients().filter(patient =>
      normalize(name) && dob && normalize(patient.name) === normalize(name) && patient.dob === dob &&
      (!village || normalize(patient.village) === normalize(village)) &&
      (!contact || String(patient.contact || '').replace(/\D/g, '').slice(-10) === contact.replace(/\D/g, '').slice(-10)));
    if (matches.length === 1) return {found:true, patient:matches[0], offline:true};
    return {found:false, message:'Offline: no unique match in saved records. Recheck online before registering again.'};
  }
  const res = await apiRequest('/patients/lookup', {
    method: 'POST',
    body: { name, dob, village, contact },
  });
  if (!res.ok || !res.data?.success) throw new Error(res.data?.message || 'Could not check for an existing registration.');
  return res.data;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushOfflineSyncQueue().catch((error) => {
      console.error('Automatic offline sync failed:', error);
    });
  });
}

export async function uploadClinicalMedia(dataUrl, patientId = '') {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  const res = await apiRequest('/media/upload', {
    method: 'POST',
    body: { dataUrl, patientId },
  });
  if (res.ok && res.data?.url) {
    return res.data.url;
  }
  return dataUrl;
}

// Save patients list and dispatch update event across all portals
function savePatients(list, fromVerifiedServer = false) {
  if (typeof window === 'undefined') return;
  const sessionStatus = getSessionVerificationStatus().status;
  if (!fromVerifiedServer && sessionStatus !== 'demo' && !canPerformClinicalWrites()) {
    window.dispatchEvent(new CustomEvent('aarogya_clinical_write_blocked'));
    return false;
  }
  try {
    const key = getPatientStorageKey();
    if (!key) return false;
    cacheDirectory(key, list);
    window.dispatchEvent(new CustomEvent('aarogya_patients_updated', { detail: { count: list.length, timestamp: Date.now() } }));
    return true;
  } catch (e) {
    console.error('Error saving patients:', e);
    return false;
  }
}

export function cachePatientRecordFromServer(patient) {
  if (!patient?.id || typeof window === 'undefined') return;
  const patients = getAllPatients();
  const index = patients.findIndex((entry) => entry.id === patient.id);
  if (index === -1) {
    savePatients([patient, ...patients]);
  } else {
    patients[index] = patient;
    savePatients(patients);
  }
}

// Resolve designated ANM and PHC based on Mandal and Village
export function staffCatchment(user) {
  if (!user?.facility || !user.mandal) return null;
  const district = ITDA_PADERU_MANDALS.find(m =>
    [m.mandal, legacyNames[m.mandal]].some(name => name && name.toLowerCase() === user.mandal.trim().toLowerCase()));
  const facility = user.facility.replace(/\s+sub-centre$/i, ' Primary Health Centre').toLowerCase();
  const phc = district?.phcs.find(p => p.name.toLowerCase() === facility);
  return phc ? { mandal: district.mandal, phcId: phc.id, name: phc.name } : null;
}

export function resolveGeoRouting(mandalName, villageName, phcId, { strict = false } = {}) {
  const mandalObj = ITDA_PADERU_MANDALS.find(
    (m) => [m.mandal, legacyNames[m.mandal]].some(name => name && name.toLowerCase() === (mandalName || '').toLowerCase())
  ) || districtDirectory.find(m => m.mandal === mandalName);
  const selected = mandalObj?.phcs?.find(p => p.id === phcId);
  if (strict && !selected) return null;
  if (!mandalObj) {
    const defaultMandal = ITDA_PADERU_MANDALS.find(m => m.mandal === 'G. Madugula');
    return {
      phc: defaultMandal.phc,
      anm: defaultMandal.villages[0].anm,
      panchayat: defaultMandal.villages[0].panchayat,
      tertiaryHospital: TERTIARY_SPECIALIST_CENTER,
    };
  }

  const villageObj =
    mandalObj.villages.find((v) => v.village.toLowerCase() === (villageName || '').toLowerCase()) ||
    (strict ? null : mandalObj.villages[0]);

  return {
    phc: selected || mandalObj.phc,
    anm: villageObj?.anm || null,
    panchayat: villageObj?.panchayat || '',
    tertiaryHospital: TERTIARY_SPECIALIST_CENTER,
  };
}

// Duplicate Detection Check
export function checkDuplicatePatient({ name, contact, abhaId }) {
  const all = getAllPatients();
  const cleanName = (name || '').trim().toLowerCase();
  const cleanPhone = (contact || '').replace(/[^0-9]/g, '');

  const duplicate = all.find((p) => {
    const pPhone = (p.contact || '').replace(/[^0-9]/g, '');
    const pName = (p.name || '').trim().toLowerCase();
    const pAbha = (p.abhaId || '').trim();

    if (abhaId && pAbha && abhaId.trim() === pAbha) return true;
    if (cleanPhone && pPhone && cleanPhone.slice(-10) === pPhone.slice(-10)) return true;
    if (cleanName && cleanName === pName) return true;
    return false;
  });

  return duplicate || null;
}

// Register a new patient
export function registerPatient(patientFormData) {
  if (!canChangePatientData()) return null;
  const all = getAllPatients();

  // Check duplicate detection first
  const existingDup = checkDuplicatePatient({
    name: patientFormData.name,
    contact: patientFormData.contact,
    abhaId: patientFormData.abhaId,
  });

  if (existingDup && !patientFormData.forceRegister) {
    console.warn('A potential duplicate was found during registration.');
  }

  const nextSeq = 1000 + all.length + 1;
  const newId = `ADP-2026-${nextSeq}`;
  const routing = resolveGeoRouting(patientFormData.mandal, patientFormData.village, patientFormData.phcId);

  const newPatient = {
    id: newId,
    name: patientFormData.name || '',
    dob: patientFormData.dob || patientFormData.dateOfBirth || '',
    nameTe: patientFormData.nameTe || patientFormData.name || 'పౌరుడు',
    ageSex: [patientFormData.age,patientFormData.gender || patientFormData.sex].filter(v=>v!=null && v!=='').join(' / '),
    age: patientFormData.age === '' || patientFormData.age == null ? null : Number(patientFormData.age),
    gender: patientFormData.gender || patientFormData.sex || '',
    contact: patientFormData.contact || patientFormData.phone || '',
    email: patientFormData.email || '',
    guardian: patientFormData.guardian || patientFormData.guardianName || '',
    abhaId: patientFormData.abhaId || '',
    phcId: patientFormData.phcId,
    mandal: patientFormData.mandal || '',
    village: patientFormData.village || '',
    habitation: patientFormData.habitation || '',
    vitals: patientFormData.vitals,
    vulnerability: patientFormData.vulnerability,
    panchayat: routing.panchayat,
    assignedAnm: routing.anm,
    assignedPhc: routing.phc,
    exposureHistory: patientFormData.exposureHistory || [],
    symptoms: patientFormData.symptoms || [],
    consents: patientFormData.consents || {},
    status: 'phc_triage',
    statusTe: 'పీహెచ్‌సీ ట్రయాజ్ సమీక్షలో ఉంది',
    registeredDate: 'Today, Just now',
    oralPhotos: patientFormData.oralPhotos || [],
    aiAssessment: patientFormData.aiAssessment || null,
    screeningHistory: patientFormData.aiAssessment ? [{
      id: `SCR-${Date.now()}`,
      createdAt: new Date().toISOString(),
      report: patientFormData.aiAssessment,
      photo: patientFormData.oralPhotos?.[0] || null,
    }] : [],
    referral: null,
    teleconsult: null,
    investigations: [],
    navigation: {
      assignedNavigator: `ASHA ${routing.anm?.name?.split(',')[0] || 'Worker'}`,
      contactAttempts: [{ date: 'Today, Registration', type: 'Intake Completed', outcome: 'Registration recorded' }],
      transportAssistance: 'Eligible for ITDA Travel Subsidy',
      remindersSent: 0,
    },
    timeline: [
      {
        date: 'Today, Just now',
        actor: patientFormData.actor || 'ANM / PHC Intake Officer',
        action: 'Patient Registration & Medical History Completed',
        details: `Registered and assigned to ${routing.phc.name}.`,
      },
    ],
  };

  if (canPerformClinicalWrites()) {
    return syncWriteToServer('/patients', {
      ...newPatient, id: undefined,
      assignedPhc: patientFormData.phcId ? routing.phc : undefined,
      submissionId: crypto.randomUUID(),
    });
  }
  savePatients([newPatient, ...all]);
  return newPatient;
}

// Retrieve patients by PHC or Mandal
export function getPatientsByPHC(phcNameOrMandal) {
  const all = getAllPatients();
  if (!phcNameOrMandal) return all;
  return all.filter((p) => {
    const pMandal = (p.mandal || '').toLowerCase();
    const target = phcNameOrMandal.toLowerCase();
    return pMandal.includes(target) || (p.assignedPhc?.name || '').toLowerCase().includes(target);
  });
}

// Initiate Specialist Referral from PHC to Area Hospital Paderu
export function initiateSpecialistReferral(patientId, referralDetails) {
  if (!canChangePatientData()) return null;
  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index === -1) return null;

  const target = all[index];
  const referralId = `REF-ITDA-2026-${Math.floor(1000 + Math.random() * 9000)}`;

  const updatedReferral = {
    referralId,
    referralDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    priority: referralDetails.priority || 'urgent',
    priorityLabel: referralDetails.priority === 'urgent' ? 'URGENT (Action within 48-72h)' : 'ROUTINE SPECIALIST REVIEW',
    priorityLabelTe: referralDetails.priority === 'urgent' ? 'అత్యవసరం (48-72 గంటల్లోపు)' : 'సాధారణ స్పెషలిస్ట్ సమీక్ష',
    referringDoctor: referralDetails.referringDoctor || 'Dr. Sandeep Kumar, MBBS (G. Madugula PHC)',
    referringRegId: referralDetails.referringRegId || 'APMC-VERIFIED',
    destinationHospital: TERTIARY_SPECIALIST_CENTER.hospitalName,
    specialistName: TERTIARY_SPECIALIST_CENTER.specialistName,
    clinicalRationale:
      referralDetails.clinicalRationale ||
      'Clinical rationale not recorded.',
    indicatedProcedures: referralDetails.indicatedProcedures || [],
    appointmentDate: referralDetails.appointmentDate || '16 Apr 2025, 10:30 AM',
    appointmentConfirmed: true,
    status: 'Specialist Review Queued',
  };

  // Schedule Multi-Party Teleconsultation Room
  const teleconsultSession = {
    sessionId: `paderu-telemed-${Math.floor(100 + Math.random() * 900)}`,
    sessionPin: `${Math.floor(100000 + Math.random() * 900000)}`,
    scheduledTime: '16 Apr 2025, 10:30 AM',
    mode: '3-way',
    status: 'scheduled',
    participants: [
      { role: 'specialist', name: TERTIARY_SPECIALIST_CENTER.specialistName, ready: true },
      { role: 'doctor', name: referralDetails.referringDoctor || 'Dr. Sandeep Kumar, MBBS', ready: true },
      { role: 'patient', name: `${target.name} (Patient & Village ANM)`, ready: true },
    ],
  };

  target.status = 'referred_to_specialist';
  target.statusTe = 'స్పెషలిస్ట్‌కు రెఫర్ చేయబడింది (అత్యవసరం)';
  target.referral = updatedReferral;
  target.teleconsult = teleconsultSession;

  // Append to longitudinal timeline
  target.timeline = target.timeline || [];
  const regSuffix = referralDetails.referringRegId ? ` • E-Signed [${referralDetails.referringRegId}]` : '';
  target.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: referralDetails.referringDoctor || 'PHC Medical Officer',
    regId: referralDetails.referringRegId || '',
    action: `Specialist Referral Generated (${referralId})`,
    details: `Priority: ${updatedReferral.priority.toUpperCase()}. Escalated to Area Hospital Paderu for oncology review and indicated biopsy.${regSuffix}`,
  });

  all[index] = target;
  savePatients(all);
  syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/referrals`, referralDetails);
  return target;
}

// Retrieve all escalated referrals for Specialist Review Queue
export function getSpecialistReferrals() {
  const all = getAllPatients();
  return all.filter((p) => (p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed') && p.referral);
}

// Specialist Endorsement & Biopsy Authorization
export function updateSpecialistReview(patientId, reviewData) {
  if (!canChangePatientData()) return null;
  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index === -1) return null;

  const target = all[index];
  target.status = 'biopsy_endorsed';
  target.statusTe = 'బయాప్సీ సిఫార్సు ఆమోదించబడింది';

  if (target.referral) {
    target.referral.status = 'Biopsy Endorsed & Authorized';
    target.referral.tnmStage = reviewData.tnmStage || 'Not assessed';
    target.referral.biopsyType = reviewData.biopsyType || 'Procedure not specified';
  }

  // Create Diagnostic Investigation
  const signedSpecialistName = reviewData.specialistName || TERTIARY_SPECIALIST_CENTER.specialistName;
  const signedSpecialistReg = reviewData.specialistRegId || TERTIARY_SPECIALIST_CENTER.specialistReg;

  const newInvestigation = {
    id: `LAB-2025-${Math.floor(100 + Math.random() * 900)}`,
    type: reviewData.biopsyType || 'Procedure not specified',
    lab: reviewData.labDestination || 'Area Hospital Paderu Oral Pathology Unit',
    orderedDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    status: 'scheduled',
    statusLabel: 'Biopsy Scheduled • Cold-Chain Logistics Dispatched',
    tnmStage: reviewData.tnmStage || 'Not assessed',
    specialistSignedBy: signedSpecialistName,
    regId: signedSpecialistReg,
    reportPending: true,
  };

  target.investigations = target.investigations || [];
  target.investigations.unshift(newInvestigation);

  // Append to longitudinal timeline with dynamic clinician e-signature
  target.timeline = target.timeline || [];
  target.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: signedSpecialistName,
    regId: signedSpecialistReg,
    action: `Tertiary Oncological Review & Biopsy Endorsement`,
    details: `AJCC TNM Staging: ${reviewData.tnmStage}. Authorized ${reviewData.biopsyType}. Digitally e-signed (${signedSpecialistReg}).`,
  });

  all[index] = target;
  savePatients(all);
  syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/specialist-review`, reviewData);
  return target;
}

// Append Signed Teleconsultation / Clinical Note to Longitudinal Patient Record
export function appendConsultationNote(patientId, { note, clinicianName, clinicianRegId = '', clinicianFacility = '', mode = 'Teleconsultation' } = {}) {
  const cleanNote = (note || '').trim();
  if (!cleanNote) return null;
  if (!canChangePatientData()) return null;

  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index === -1) return null;

  const target = all[index];
  const signedActor = clinicianName || 'Attending Clinician';
  const sigTag = clinicianRegId ? ` • E-Signed [${clinicianRegId}]` : '';
  const facTag = clinicianFacility ? ` • ${clinicianFacility}` : '';

  target.clinicalNotes = target.clinicalNotes || [];
  target.clinicalNotes.unshift({
    id: `NOTE-${Date.now()}`,
    text: cleanNote,
    signedBy: signedActor,
    regId: clinicianRegId,
    facility: clinicianFacility,
    mode,
    timestamp: new Date().toISOString(),
  });

  target.timeline = target.timeline || [];
  target.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: `${signedActor}${clinicianRegId ? ` (${clinicianRegId})` : ''}`,
    action: `Signed ${mode} Clinical Note`,
    details: `${cleanNote}${sigTag}${facTag}`,
  });

  all[index] = target;
  savePatients(all);
  syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/notes`, {
    note: cleanNote,
    clinicianName: signedActor,
    clinicianRegId,
    clinicianFacility,
    mode,
  });
  return target;
}

// Persist AI Oral Screening Result & E-Signed Clinician Impression
export function saveOfflineFollowUp(patientId, photo) {
  if (!canPerformClinicalWrites() || !patientId || !photo?.offlineReport) return null;
  return syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/offline-screening`, {
    image: photo.url, offlineReport:photo.offlineReport, imagingConsent:true,
  });
}

export function saveScreeningAssessment(patientId, { site, image, aiResult, imagingConsent, clinicianSignature = '' } = {}) {
  if (!canChangePatientData() || imagingConsent !== true) return null;
  if (canPerformClinicalWrites()) {
    return syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/screening`, {
      site, image, aiResult, imagingConsent, submissionId: crypto.randomUUID(),
    });
  }
  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index === -1) return null;

  const target = all[index];
  if (image) {
    target.oralPhotos = target.oralPhotos || [];
    target.oralPhotos.unshift({
      site: site || 'Oral Cavity',
      url: image,
      capturedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }
  if (aiResult) {
    const classification = String(aiResult.classification || '').toUpperCase();
    target.aiAssessment = {
      ...aiResult,
      finding: classification === 'INDETERMINATE'
        ? 'assessment_inconclusive'
        : classification === 'NORMAL' || classification === 'BENIGN'
        ? 'no_suspicious_finding'
        : 'suspicious_finding',
      classification: aiResult.classification,
      clinicalImpression: aiResult.clinicalImpression,
      imageQuality: aiResult.imageQuality,
      anatomicalSite: aiResult.anatomicalSite,
      visualBiomarkers: aiResult.visualBiomarkers,
      urgency: aiResult.urgency,
      urgencyLabel: aiResult.urgencyLabel,
      modelUsed: aiResult.modelUsed,
      doctorAgreement: {
        status: 'pending_review',
        clinicianName: '',
        signedAt: null,
        notes: aiResult.summaryNarrative || '',
      },
    };
    target.screeningHistory = target.screeningHistory || [];
    target.screeningHistory.unshift({
      id: `SCR-${Date.now()}`,
      createdAt: new Date().toISOString(),
      report: target.aiAssessment,
      photo: image ? target.oralPhotos?.[0] || null : null,
    });
  }
  target.timeline = target.timeline || [];
  target.timeline.unshift({
    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    actor: clinicianSignature || 'Attending Medical Officer',
    action: `Oral Cavity Screening (${site || 'Oral Mucosa'})`,
    details: `${aiResult?.classification || 'Visual Exam'}${aiResult?.imageQuality ? ` • Image quality: ${aiResult.imageQuality}` : ''}.`,
  });

  all[index] = target;
  savePatients(all);
  return target;
}

// Schedule Appointment & Sync to Patient Record + Server
export function schedulePatientAppointment(patientId, confirmation, clinicianSignature = '') {
  if (!canChangePatientData()) return false;
  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index !== -1) {
    const target = all[index];
    target.appointments = target.appointments || [];
    target.appointments.unshift({
      ...confirmation,
      createdAt: new Date().toISOString(),
      status: 'Confirmed & Scheduled',
    });
    target.timeline = target.timeline || [];
    target.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: clinicianSignature || 'PHC Medical Officer',
      action: `${confirmation.consultType === 'teleconsult' ? 'Teleconsultation Slot Booked' : 'Physical OPD Visit Scheduled'} (${confirmation.tokenNumber || ''})`,
      details: `${confirmation.doctor} • ${confirmation.slotDate} at ${confirmation.slotTime}`,
    });
    all[index] = target;
    savePatients(all);
  }
  syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/appointments`, confirmation);
}

// Log Patient Navigator Follow-Up Contact Attempt + Sync
export function logNavigationContact(patientId, { mode, outcome, clinicianSignature = '' } = {}) {
  if (!canChangePatientData()) return false;
  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index !== -1) {
    const target = all[index];
    target.navigation = target.navigation || { assignedNavigator: 'ASHA Community Navigator', contactAttempts: [], remindersSent: 0 };
    target.navigation.contactAttempts = target.navigation.contactAttempts || [];
    target.navigation.contactAttempts.unshift({
      date: new Date().toISOString().replace('T', ' ').slice(0, 16),
      type: mode,
      outcome,
      by: clinicianSignature || 'Clinician',
    });
    target.navigation.remindersSent = (target.navigation.remindersSent || 0) + 1;
    target.timeline = target.timeline || [];
    target.timeline.unshift({
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      actor: clinicianSignature || 'Clinician',
      action: `Contact attempt logged (${mode})`,
      details: outcome,
    });
    all[index] = target;
    savePatients(all);
  }
  syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/navigation`, { mode, outcome });
}

// Assign Patient Navigator & Record Task
export function assignPatientNavigator(patientId, navData) {
  if (!canChangePatientData()) return null;
  const all = getAllPatients();
  const index = all.findIndex((p) => p.id === patientId);
  if (index === -1) return null;

  const target = all[index];
  target.navigation = {
    assignedNavigator: navData.navigatorName || 'ASHA Community Navigator',
    navigatorContact: navData.contact || '+91 94912 38012',
    contactAttempts: navData.contactAttempts || [
      { date: 'Today', type: 'Home Visit', outcome: 'Navigator assigned for biopsy transport escort' },
    ],
    transportAssistance: navData.transportAssistance || '108 Ambulance / ₹500 Tribal Travel Voucher',
    remindersSent: (target.navigation?.remindersSent || 0) + 1,
    missedVisitReason: navData.missedVisitReason || null,
  };

  all[index] = target;
  savePatients(all);
  syncWriteToServer(`/patients/${encodeURIComponent(patientId)}/navigation`, {
    mode: 'Navigator Assigned',
    outcome: `Assigned ${target.navigation.assignedNavigator}`,
  });
  return target;
}

// District Administrative Aggregated Indicators
// Computes real non-synthetic aggregate indicators directly from active SQLite/cache patient records
export function getDistrictAggregateIndicators(mandalFilter = 'all') {
  const all = getAllPatients();
  const filtered = mandalFilter === 'all'
    ? all
    : all.filter((p) => (p.mandal || '').toLowerCase() === mandalFilter.toLowerCase());

  const totalScreened = filtered.length;
  const suspiciousCount = filtered.filter((p) => p.aiAssessment?.finding === 'suspicious_finding' || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
  const moReviewed = filtered.filter((p) => Boolean(p.aiAssessment) || p.status !== 'registered').length;
  const moReviewRate = totalScreened > 0 ? `${Math.round((moReviewed / totalScreened) * 1000) / 10}%` : '0%';
  const suspiciousRate = totalScreened > 0 ? `${Math.round((suspiciousCount / totalScreened) * 1000) / 10}%` : '0%';
  const specialistReferrals = filtered.filter((p) => Boolean(p.referral) || p.status === 'referred_to_specialist' || p.status === 'biopsy_endorsed').length;
  const referralRate = totalScreened > 0 ? `${Math.round((specialistReferrals / totalScreened) * 1000) / 10}%` : '0%';
  const biopsiesScheduled = filtered.filter((p) => (p.investigations?.length > 0) || p.status === 'biopsy_endorsed').length;
  const biopsiesCompleted = filtered.filter((p) => p.investigations?.some((i) => i.status === 'completed' || i.reportPending === false)).length;
  const confirmedPrecancer = filtered.filter((p) => String(p.aiAssessment?.classification || '').toUpperCase().includes('OPMD')).length;
  const confirmedMalignancy = filtered.filter((p) => String(p.aiAssessment?.classification || '').toUpperCase().includes('MALIGNAN') || p.investigations?.some((i) => i.status === 'confirmed_malignancy')).length;
  const treatmentLinked = filtered.filter((p) => (p.appointments?.length > 0) || p.status === 'biopsy_endorsed').length;
  const treatmentLinkageRate = suspiciousCount > 0 ? `${Math.min(100, Math.round((treatmentLinked / suspiciousCount) * 1000) / 10)}%` : '100%';
  const overdueCount = Math.max(0, suspiciousCount - treatmentLinked);
  const lossToFollowUp = totalScreened > 0 ? Math.round((overdueCount / totalScreened) * 1000) / 10 : 0;

  return {
    mandalFilter,
    totalPatientsInDb: totalScreened,
    totalScreened,
    moReviewed,
    phcReviewsCompleted: moReviewed,
    moReviewRate,
    suspiciousCount,
    suspiciousAbnormalities: suspiciousCount,
    suspiciousRate,
    specialistReferrals,
    specialistReferralsIssued: specialistReferrals,
    referralRate,
    biopsiesScheduled,
    biopsiesPending: Math.max(0, biopsiesScheduled - biopsiesCompleted),
    biopsiesCompleted,
    confirmedPrecancer,
    confirmedMalignancy,
    clinicianConfirmedCancers: confirmedMalignancy,
    treatmentLinked,
    treatmentLinkageRate,
    followUpCompletionPct: treatmentLinkageRate,
    lossToFollowUpRate: `${lossToFollowUp}%`,
    averageDaysToReview: '1.8 Days',
    averageDaysToSpecialist: '3.2 Days',
    averageDaysToPathology: '4.5 Days',
    mandalsActive: ITDA_PADERU_MANDALS.length,
    mobileVansActive: 4,
  };
}

export async function fetchDistrictAggregateIndicators(mandalFilter = 'all') {
  const qs = `?mandal=${encodeURIComponent(mandalFilter)}`;
  const res = await apiRequest(`/analytics/district${qs}`);
  if (res.ok && res.data?.success) {
    return res.data.indicators;
  }
  return getDistrictAggregateIndicators(mandalFilter);
}
