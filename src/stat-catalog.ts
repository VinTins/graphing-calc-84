export const calcItems=['1-Var Stats','2-Var Stats','Med-Med','LinReg(ax+b)','QuadReg','CubicReg','QuartReg','LinReg(a+bx)',
  'LnReg','ExpReg','PwrReg','Logistic','SinReg','Manual-Fit','QuickPlot & Fit-EQ'] as const

export const testItems=['Z-Test','T-Test','2-SampZTest','2-SampTTest','1-PropZTest','2-PropZTest','ZInterval','TInterval',
  '2-SampZInt','2-SampTInt','1-PropZInt','2-PropZInt','χ²-Test','χ²GOF-Test','2-SampFTest','LinRegTTest','LinRegTInt','ANOVA'] as const

export const statLabels=['Data','Stats','No','Yes','SetUpEditor',...calcItems,...testItems] as const
