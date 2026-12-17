import dictionary from '../oncology_dictionary.json' with {type:'json'}
export {dictionary}
export const classes = ['NORMAL','BENIGN','OPMD_LOW_RISK','OPMD_HIGH_RISK','SUSPICIOUS_MALIGNANCY','INDETERMINATE']
export function check(valid: unknown): asserts valid {
  if (!valid) throw new RangeError('Invalid or incomplete input')
}
