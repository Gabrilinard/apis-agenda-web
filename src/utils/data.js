const mesmoDia = (a, b) => String(a).split('T')[0] === String(b).split('T')[0];

// toISOString() usa o horário mundial: depois das 21h em Brasília, devolveria o dia seguinte.
const formatarDataISO = (data) => [
  data.getFullYear(),
  String(data.getMonth() + 1).padStart(2, '0'),
  String(data.getDate()).padStart(2, '0'),
].join('-');

module.exports = { mesmoDia, formatarDataISO };
