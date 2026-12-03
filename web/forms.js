// Termite forms: "My details" kept on this device, and matching form fields and blanks to them for autofill.
export const FIELDS = [
  ['fullName', 'Full name'], ['firstName', 'First (given) name'], ['lastName', 'Last (family) name'], ['email', 'Email'], ['phone', 'Phone'],
  ['address1', 'Address line 1'], ['address2', 'Address line 2'], ['city', 'City or town'], ['region', 'State, province or region'], ['postal', 'Postal code'], ['country', 'Country'],
  ['company', 'Company or organisation'], ['jobTitle', 'Job title'], ['website', 'Website'], ['dob', 'Date of birth (optional)'],
];
export const getProfile = () => { try { return JSON.parse(localStorage.getItem('termite.profile') || '{}'); } catch (e) { return {}; } };
export const setProfile = p => { try { localStorage.setItem('termite.profile', JSON.stringify(p)); } catch (e) {} };
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
// most specific first, so "email address" is an email and not an address, and "company name" is not a person's name
const RULES = [
  ['dob', ['dateofbirth', 'dob', 'birthdate', 'birthday', 'fechadenacimiento', 'datedenaissance', 'geburtsdatum']],
  ['email', ['email', 'emailaddress', 'mail', 'correo', 'courriel']],
  ['website', ['website', 'web', 'url', 'homepage', 'webpage']],
  ['company', ['company', 'companyname', 'organisation', 'organization', 'employer', 'business', 'businessname', 'firm', 'empresa', 'societe', 'firma']],
  ['jobTitle', ['jobtitle', 'position', 'occupation', 'designation', 'profession', 'role', 'cargo', 'poste']],
  ['firstName', ['firstname', 'givenname', 'forename', 'fname', 'first', 'nombre', 'prenom', 'vorname']],
  ['lastName', ['lastname', 'surname', 'familyname', 'lname', 'last', 'apellido', 'apellidos', 'nomdefamille', 'nachname']],
  ['phone', ['phone', 'telephone', 'tel', 'mobile', 'cell', 'cellphone', 'phonenumber', 'contactnumber', 'telefono', 'telefon']],
  ['address2', ['addressline2', 'address2', 'apartment', 'suite', 'unit', 'apt']],
  ['postal', ['postcode', 'postalcode', 'zip', 'zipcode', 'pincode', 'codigopostal', 'codepostal', 'plz']],
  ['city', ['city', 'town', 'suburb', 'locality', 'ciudad', 'ville', 'stadt', 'cityortown', 'towncity']],
  ['region', ['state', 'province', 'region', 'county', 'parish', 'district', 'prefecture', 'stateprovince', 'provincia']],
  ['country', ['country', 'nation', 'countryofresidence', 'pais', 'pays', 'land']],
  ['address1', ['address', 'addressline1', 'address1', 'street', 'streetaddress', 'residentialaddress', 'homeaddress', 'mailingaddress', 'postaladdress', 'direccion', 'adresse']],
  ['fullName', ['name', 'fullname', 'yourname', 'applicantname', 'contactname', 'printname', 'printedname', 'nameinfull', 'signatoryname', 'clientname', 'customername', 'nombrecompleto', 'nom']],
  ['date', ['date', 'today', 'datesigned', 'signaturedate', 'signeddate', 'currentdate', 'fecha', 'datum']],
];
export function match(label){ const n = norm(label); if (!n) return null;
  for (const [k, words] of RULES) if (words.includes(n)) return k;
  for (const [k, words] of RULES) if (k !== 'date' && words.some(w => w.length > 3 && n.includes(w))) return k;
  if (/date/.test(n) && !/birth|expir|issue|start|end|from|to$/.test(n)) return 'date';
  return null; }
export function value(key, p = getProfile()){
  if (key === 'date') return new Date().toLocaleDateString();
  if (key === 'fullName') return p.fullName || [p.firstName, p.lastName].filter(Boolean).join(' ');
  if (key === 'firstName') return p.firstName || (p.fullName || '').split(/\s+/)[0] || '';
  if (key === 'lastName') return p.lastName || (p.fullName || '').split(/\s+/).slice(1).join(' ') || '';
  return p[key] || ''; }
export const suggest = label => { const k = match(label); return k ? value(k) : ''; };
export const pretty = name => String(name || '').split('.').pop().replace(/\[\d+\]/g, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
