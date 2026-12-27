import test from 'node:test'
import assert from 'node:assert/strict'
import {practiceText} from '../src/practice-input.ts'

test('Warning mode retains the full answer',()=>{
  assert.deepEqual(practiceText('甲甲','甲乙乙甲',{type:'paragraph',limit:3},false),
    {value:'甲乙乙甲',clipped:false})
})

test('Strict mode clips the insertion and preserves the existing suffix',()=>{
  assert.deepEqual(practiceText('甲乙丙','甲乙あいう乙丙',{type:'paragraph',limit:5},true,5),
    {value:'甲乙あ乙丙',clipped:true})
  assert.deepEqual(practiceText('甲甲甲甲','甲甲乙乙乙甲甲',{type:'paragraph',limit:5},true),
    {value:'甲甲乙甲甲',clipped:true})
  assert.deepEqual(practiceText('甲甲甲甲甲','甲甲乙甲甲甲',{type:'line',limit:5},true),
    {value:'甲甲甲甲甲',clipped:true})
})

test('Strict mode respects graphemes and leaves old oversized answers intact when deleting',()=>{
  assert.deepEqual(practiceText('あ','あ👨‍👩‍👧‍👦い',{type:'paragraph',limit:2},true),
    {value:'あ👨‍👩‍👧‍👦',clipped:true})
  assert.deepEqual(practiceText('甲乙丙丁','甲乙丙',{type:'line',limit:2},true),
    {value:'甲乙丙',clipped:false})
})

test('Numeric inputs normalize newly entered text without removing the suffix',()=>{
  assert.deepEqual(practiceText('12','1３2',{type:'line',accept:'integer',limit:3},true),
    {value:'132',clipped:false})
  assert.deepEqual(practiceText('12','1３x2',{type:'line',accept:'integer',limit:3},true),
    {value:'12',clipped:false,invalid:'characters'})
})

test('Invalid replacements never erase selected text or change a pasted number',()=>{
  const field={type:'line',accept:'integer',limit:5}
  for(const replacement of ['-12','1.2','abc','12\n34'])
    assert.deepEqual(practiceText('98765',replacement,field,true),
      {value:'98765',clipped:false,invalid:replacement.includes('\n')?'line':'characters'})
  assert.deepEqual(practiceText('abc','a\nbc',{type:'line'},false),
    {value:'abc',clipped:false,invalid:'line'})
})

test('Restored answers over the limit remain editable without losing selected text',()=>{
  const field={type:'paragraph',limit:3}
  assert.deepEqual(practiceText('ABCDE','ABXDE',field,true),{value:'ABXDE',clipped:false})
  assert.deepEqual(practiceText('ABCDE','ABXYDE',field,true),{value:'ABXDE',clipped:true})
})
