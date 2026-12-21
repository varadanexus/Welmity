// Ledger amounts are in ten-thousandths of a rupee. Formatting never changes stored units.
const format=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:4});
export const inrUnits=(units:number)=>format.format(units/10000);