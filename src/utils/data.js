const mesmoDia = (a, b) => String(a).split('T')[0] === String(b).split('T')[0];

// toISOString() usa o horário mundial: depois das 21h em Brasília, devolveria o dia seguinte.
const formatarDataISO = (data) => [
  data.getFullYear(),
  String(data.getMonth() + 1).padStart(2, '0'),
  String(data.getDate()).padStart(2, '0'),
].join('-');

// Recusa também dias que não existem, como 2027-02-30.
const diaValido = (dia) => {
  if (typeof dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
  const data = new Date(`${dia}T00:00:00Z`);
  return !Number.isNaN(data.getTime()) && data.toISOString().startsWith(dia);
};

const formatarDataBR = (dia) => dia.split('-').reverse().join('/');

// '9:00', '09:00' e '09:00:00' são o mesmo horário.
const formatarHorario = (horario) => {
  const partes = String(horario || '').trim().match(/^(\d{1,2}):(\d{2})/);
  return partes ? `${partes[1].padStart(2, '0')}:${partes[2]}` : '';
};

module.exports = { mesmoDia, formatarDataISO, formatarDataBR, diaValido, formatarHorario };
