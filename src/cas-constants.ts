interface PhysicalConstant { value:string; unit:string }

// Defining constants use the 2019 SI. The vacuum values are 2022 CODATA estimates.
export const physicalConstants: Readonly<Record<string,PhysicalConstant>> = {
  _c:{value:'299792458',unit:'_m/_s'},
  _q:{value:'1.602176634e-19',unit:'_C'},
  _h:{value:'6.62607015e-34',unit:'_J*_s'},
  _k:{value:'1.380649e-23',unit:'_J/_K'},
  _NA:{value:'6.02214076e23',unit:'1/_mol'},
  _e0:{value:'8.8541878188e-12',unit:'_F/_m'},
  _mu0:{value:'1.25663706127e-6',unit:'_N/_A^2'},
  _g:{value:'9.80665',unit:'_m/_s^2'},
}
