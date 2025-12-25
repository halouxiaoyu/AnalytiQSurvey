import React from 'react';
import { Form, Radio, Checkbox, Input, Cascader, Space } from 'antd';
import areaOptions from './areaOptions';

interface QuestionOption {
  id: number;
  text: string;
  value?: number;
  is_other?: boolean;
}

interface Question {
  id: number;
  text: string;
  type: string;
  options?: QuestionOption[] | string[];
  required?: boolean;
  dimension_id?: number;
  dimension_name?: string;
  branch_rules?: any[];
  sub_questionnaires?: any[];
  parent_id?: number;
  level?: number;
  multiline?: boolean;
  input_rows?: number;
}

interface QuestionItemProps {
  question: Question;
  index: string;
  value: any;
  onChange: (value: any) => void;
  error?: string;
}

const QuestionItem: React.FC<QuestionItemProps> = ({ question, index, value, onChange, error }) => {
  const renderQuestionContent = () => {
    switch (question.type) {
      case 'single':
        return (
          <Radio.Group
            value={value}
            onChange={e => onChange(e.target.value)}
            style={{ width: '100%' }}
          >
            <Space direction="vertical" style={{ width: '100%' }}>
              {(question.options || []).map((option, optIndex) => {
                const optionValue = typeof option === 'string' ? option : option.text;
                const optionKey = typeof option === 'string' ? optIndex : option.id;
                return (
                  <Radio key={optionKey} value={optionValue}>
                    {optionValue}
                  </Radio>
                );
              })}
            </Space>
          </Radio.Group>
        );
        
      case 'multiple':
        return (
          <Checkbox.Group
            value={value || []}
            onChange={checkedValues => onChange(checkedValues)}
            style={{ width: '100%' }}
          >
            <Space direction="vertical" style={{ width: '100%' }}>
              {(question.options || []).map((option, optIndex) => {
                const optionValue = typeof option === 'string' ? option : option.text;
                const optionKey = typeof option === 'string' ? optIndex : option.id;
                return (
                  <Checkbox key={optionKey} value={optionValue}>
                    {optionValue}
                  </Checkbox>
                );
              })}
            </Space>
          </Checkbox.Group>
        );
        
      case 'text':
        if (question.multiline || (question.input_rows && question.input_rows > 1)) {
          return (
            <Input.TextArea
              value={value || ''}
              onChange={e => onChange(e.target.value)}
              rows={question.input_rows || 3}
              placeholder="请输入内容"
              maxLength={600}
            />
          );
        }
        return (
          <Input
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            placeholder="请输入内容"
            maxLength={60}
          />
        );
        
      case 'address':
        return (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Cascader
              options={areaOptions}
              value={value?.area || []}
              onChange={val => onChange({ ...value, area: val })}
              placeholder="请选择省/市/区"
              style={{ width: '100%' }}
            />
            <Input.TextArea
              value={value?.detail || ''}
              onChange={e => onChange({ ...value, detail: e.target.value })}
              placeholder="请输入详细地址"
              rows={4}
              maxLength={100}
            />
          </Space>
        );
        
      default:
        return (
          <Input
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            placeholder="请输入内容"
          />
        );
    }
  };

  return (
    <Form.Item
      label={
        <span>
          <span style={{ marginRight: 8 }}>{index}.</span>
          {question.text}
          {question.required && <span style={{ color: 'red', marginLeft: 4 }}>*</span>}
          {question.branch_rules && question.branch_rules.length > 0 && (
            <span style={{ color: '#3056a5', fontSize: 12, marginLeft: 8 }}>
              （此题设置了跳转）
            </span>
          )}
        </span>
      }
      validateStatus={error ? 'error' : ''}
      help={error}
      required={question.required}
    >
      {renderQuestionContent()}
    </Form.Item>
  );
};

export default QuestionItem;